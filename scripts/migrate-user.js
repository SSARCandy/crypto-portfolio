const fs = require('fs');
const path = require('path');
const { FieldPath } = require('firebase-admin/firestore');
const { getAdminAuth, getAdminFirestore } = require('../lib/firebaseAdmin');
const { CLOUD_WALLETS, LOCAL_ONLY_WALLETS } = require('../lib/walletConstants');

const CONFIG_PATH = path.resolve(__dirname, '..', 'config', 'config.json');
const DATA_COLLECTIONS = ['asset', 'nav', 'config'];

function parseArgs(argv) {
  const args = {
    list: false,
    from: '',
    to: '',
    email: '',
    dryRun: false,
    overwrite: false,
    keepLocalConfig: false,
    deleteOld: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--list' || arg === '-l') {
      args.list = true;
    } else if (arg === '--from' && argv[i + 1]) {
      args.from = argv[++i].trim();
    } else if (arg === '--to' && argv[i + 1]) {
      args.to = argv[++i].trim();
    } else if (arg === '--email' && argv[i + 1]) {
      args.email = argv[++i].trim();
    } else if (arg === '--dry-run') {
      args.dryRun = true;
    } else if (arg === '--overwrite') {
      args.overwrite = true;
    } else if (arg === '--keep-local-config') {
      args.keepLocalConfig = true;
    } else if (arg === '--delete-old') {
      args.deleteOld = true;
    } else if (arg === '--help' || arg === '-h') {
      printUsage();
      process.exit(0);
    } else {
      console.error(`Unknown argument: ${arg}`);
      printUsage();
      process.exit(1);
    }
  }

  return args;
}

function printUsage() {
  console.log(`
One-step user migration tool (Firestore data + cloud wallets + local config cleanup)

Usage:
  node scripts/migrate-user.js --list
  node scripts/migrate-user.js --from <oldId> --email <googleEmail> [options]
  node scripts/migrate-user.js --from <oldId> --to <firebaseUid> [options]

Options:
  -l, --list            List signed-in Firebase Auth users and remaining legacy accounts
  --from <oldId>        Source legacy ID (e.g. user.example.com)
  --email <email>       Look up target Firebase Auth UID by Google email
  --to <uid>            Target Firebase Auth UID directly
  --dry-run             Preview all changes without writing anything
  --overwrite           Allow overwriting existing target Firestore docs
  --keep-local-config   Do not remove migrated legacy entries from config/config.json
  --delete-old          Delete source asset (incl. yearly history)/nav/config docs in Firestore after verifying
  -h, --help            Show this help message
`);
}

function summarizeDoc(col, data) {
  if (!data) return 'missing';
  if (col === 'asset') {
    const assetCount = Array.isArray(data.data) ? data.data.length : 0;
    const posCount = Array.isArray(data.positions) ? data.positions.length : 0;
    return `${assetCount} assets, ${posCount} positions`;
  }
  if (col === 'nav') {
    const dates = Object.keys(data).sort();
    if (dates.length === 0) return '0 daily entries';
    return `${dates.length} daily entries (${dates[0]} .. ${dates[dates.length - 1]})`;
  }
  if (col === 'config') {
    return `${Object.keys(data).length} keys`;
  }
  return `${Object.keys(data).length} fields`;
}

function extractWalletsFromConfig(config, accountId) {
  const wallets = [];
  const skippedLocalOnly = [];
  let index = 0;

  for (const type of LOCAL_ONLY_WALLETS) {
    const entries = Array.isArray(config[type]) ? config[type] : [];
    const matched = entries.filter(entry => entry && entry.id === accountId);
    if (matched.length > 0) {
      skippedLocalOnly.push(`${type} (${matched.length})`);
    }
  }

  for (const type of CLOUD_WALLETS) {
    const entries = Array.isArray(config[type]) ? config[type] : [];
    for (const entry of entries) {
      if (!entry || entry.id !== accountId) continue;
      const credentials = {};
      for (const k of Object.keys(entry)) {
        if (k === 'id') continue;
        if (type === 'ethereum' && k === 'api_key') continue;
        credentials[k] = entry[k];
      }
      index += 1;
      wallets.push({
        id: `w_migrated_${type}_${index}`,
        type,
        enabled: true,
        credentials,
      });
    }
  }
  return { wallets, skippedLocalOnly };
}

function updateLocalConfig(fromId, toUid, dryRun) {
  const raw = fs.readFileSync(CONFIG_PATH, 'utf8');
  const parsed = JSON.parse(raw);
  let removedCloud = 0;
  let updatedLocalOnly = 0;

  for (const type of CLOUD_WALLETS) {
    if (!Array.isArray(parsed[type])) continue;
    const before = parsed[type].length;
    parsed[type] = parsed[type].filter(entry => !entry || entry.id !== fromId);
    removedCloud += before - parsed[type].length;
  }

  for (const type of LOCAL_ONLY_WALLETS) {
    if (!Array.isArray(parsed[type])) continue;
    for (const entry of parsed[type]) {
      if (entry && entry.id === fromId) {
        entry.id = toUid;
        updatedLocalOnly += 1;
      }
    }
  }

  console.log('\n[config/config.json]');
  if (removedCloud === 0 && updatedLocalOnly === 0) {
    console.log(`  No entries found for id="${fromId}".`);
    return;
  }
  if (removedCloud > 0) {
    console.log(`  Will remove ${removedCloud} migrated cloud wallet entry(ies) for "${fromId}" (prevents duplicate fetches).`);
  }
  if (updatedLocalOnly > 0) {
    console.log(`  Will update ${updatedLocalOnly} local-only wallet entry(ies) id "${fromId}" -> "${toUid}".`);
  }

  if (dryRun) {
    console.log('  [dry-run] Skipping backup and config.json write.');
    return;
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = path.resolve(
    path.dirname(CONFIG_PATH),
    `config.backup.${stamp}.json`,
  );
  fs.writeFileSync(backupPath, raw, 'utf8');
  fs.writeFileSync(CONFIG_PATH, `${JSON.stringify(parsed, null, 2)}\n`, 'utf8');
  console.log(`  Backup saved: ${backupPath}`);
  console.log(`  Updated: ${CONFIG_PATH}`);
}

async function listStatus() {
  const auth = getAdminAuth();
  const db = getAdminFirestore();
  const config = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));

  const [usersResult, walletsSnap, assetsSnap] = await Promise.all([
    auth.listUsers(100),
    db.collection('wallets').get(),
    db.collection('asset').get(),
  ]);

  const cloudWalletCounts = {};
  walletsSnap.forEach((docSnap) => {
    const items = Array.isArray(docSnap.data().wallets) ? docSnap.data().wallets : [];
    cloudWalletCounts[docSnap.id] = items.length;
  });

  const assetIds = new Set(assetsSnap.docs.map(d => d.id));

  console.log('=== Firebase Auth Users ===');
  if (usersResult.users.length === 0) {
    console.log('  (none)');
  } else {
    for (const u of usersResult.users) {
      const wCount = cloudWalletCounts[u.uid] || 0;
      const hasAsset = assetIds.has(u.uid);
      const status = hasAsset && wCount > 0 ? 'MIGRATED' : 'NEEDS MIGRATION';
      console.log(
        `  [${status}] ${u.email || '(no email)'} (${u.displayName || '-'}) | uid=${u.uid} | cloudWallets=${wCount}, hasAsset=${hasAsset}`,
      );
    }
  }

  const legacyAccounts = {};
  for (const type of [...CLOUD_WALLETS, ...LOCAL_ONLY_WALLETS]) {
    const entries = Array.isArray(config[type]) ? config[type] : [];
    for (const entry of entries) {
      if (!entry || !entry.id) continue;
      if (cloudWalletCounts[entry.id] !== undefined) continue;
      if (!legacyAccounts[entry.id]) legacyAccounts[entry.id] = [];
      legacyAccounts[entry.id].push(type);
    }
  }

  console.log('\n=== Remaining Legacy Accounts in config/config.json ===');
  const legacyIds = Object.keys(legacyAccounts);
  if (legacyIds.length === 0) {
    console.log('  (none — all accounts migrated!)');
  } else {
    for (const id of legacyIds) {
      console.log(`  ${id} (${legacyAccounts[id].length} wallets: ${legacyAccounts[id].join(', ')})`);
    }
  }
}

async function resolveTargetUser(args) {
  const auth = getAdminAuth();
  if (args.email) {
    const userRecord = await auth.getUserByEmail(args.email);
    console.log(
      `Resolved email "${args.email}" -> uid="${userRecord.uid}" (${userRecord.displayName || 'no displayName'})`,
    );
    return userRecord;
  }
  try {
    return await auth.getUser(args.to);
  } catch (e) {
    return { uid: args.to, email: '', displayName: '', photoURL: '' };
  }
}

async function syncUserDirectory(db, userRecord) {
  if (!userRecord || !userRecord.uid) return;
  const profile = {
    uid: userRecord.uid,
    email: userRecord.email || '',
    displayName: userRecord.displayName || '',
    photoURL: userRecord.photoURL || '',
    updatedAt: Date.now(),
  };
  await db.doc(`users/${userRecord.uid}`).set(profile, { merge: true });
  if (userRecord.email) {
    const emailKey = userRecord.email.trim().toLowerCase();
    await db.doc(`userByEmail/${emailKey}`).set(
      {
        uid: userRecord.uid,
        email: userRecord.email,
        displayName: userRecord.displayName || '',
        updatedAt: Date.now(),
      },
      { merge: true },
    );
  }
  console.log(`  Synced user directory: users/${userRecord.uid}${userRecord.email ? ` & userByEmail/${userRecord.email.toLowerCase()}` : ''}`);
}

// Yearly holding snapshots live in the asset/{id}/history/{YYYY} subcollection,
// which copying the asset/{id} doc does not include.
async function planHistory(db, fromId, toUid, overwrite) {
  const srcSnap = await db.collection(`asset/${fromId}/history`).get();
  const plan = [];
  for (const srcDoc of srcSnap.docs) {
    const dstRef = db.doc(`asset/${toUid}/history/${srcDoc.id}`);
    const dstSnap = await dstRef.get();
    const data = srcDoc.data();
    const days = Object.keys(data).sort();

    console.log(
      `  asset/${fromId}/history/${srcDoc.id}: ${days.length} day(s)${days.length > 0 ? ` (${days[0]} .. ${days[days.length - 1]})` : ''}`,
    );
    if (dstSnap.exists) {
      console.log(`  asset/${toUid}/history/${srcDoc.id}: ALREADY EXISTS (${Object.keys(dstSnap.data()).length} day(s))`);
      if (!overwrite) {
        console.error(
          `\nRefusing to overwrite existing asset/${toUid}/history/${srcDoc.id}. Pass --overwrite to merge into it.`,
        );
        process.exit(1);
      }
    }
    plan.push({ year: srcDoc.id, srcRef: srcDoc.ref, dstRef, data, days });
  }
  if (plan.length === 0) {
    console.log(`  asset/${fromId}/history: none`);
  }
  return plan;
}

async function copyHistory(plan, fromId, toUid) {
  for (const { year, dstRef, data, days } of plan) {
    if (days.length > 0) {
      // Replace whole days from the source; keep days only the target has.
      await dstRef.set(data, { mergeFields: days.map(day => new FieldPath(day)) });
      const check = await dstRef.get();
      const copied = check.exists ? check.data() : {};
      if (!days.every(day => copied[day] !== undefined)) {
        throw new Error(`Verification failed: asset/${toUid}/history/${year} is missing days after write.`);
      }
    }
    console.log(`  Copied & verified: asset/${fromId}/history/${year} -> asset/${toUid}/history/${year} (${days.length} day(s))`);
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (args.list) {
    await listStatus();
    process.exit(0);
  }

  if (!args.from || (!args.to && !args.email)) {
    console.error('Error: --from and either --email or --to are required (or use --list).');
    printUsage();
    process.exit(1);
  }

  const targetUser = await resolveTargetUser(args);
  const targetUid = targetUser.uid;
  if (args.from === targetUid) {
    console.error('Error: source and target ID must be different.');
    process.exit(1);
  }

  const db = getAdminFirestore();
  const config = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));

  console.log(`\nFull Migration: "${args.from}" -> "${targetUid}"${args.dryRun ? ' (DRY RUN)' : ''}`);

  // 1. Inspect Firestore portfolio docs (asset, nav, config)
  console.log('\n[1/3 Firestore Data: asset / nav / config]');
  const docPlan = [];
  for (const col of DATA_COLLECTIONS) {
    const srcRef = db.doc(`${col}/${args.from}`);
    const dstRef = db.doc(`${col}/${targetUid}`);
    const [srcSnap, dstSnap] = await Promise.all([srcRef.get(), dstRef.get()]);

    console.log(
      `  ${col}/${args.from}: ${srcSnap.exists ? summarizeDoc(col, srcSnap.data()) : 'NOT FOUND'}`,
    );
    console.log(
      `  ${col}/${targetUid}: ${dstSnap.exists ? `ALREADY EXISTS (${summarizeDoc(col, dstSnap.data())})` : 'empty'}`,
    );

    if (!srcSnap.exists) continue;
    if (dstSnap.exists && !args.overwrite) {
      console.error(
        `\nRefusing to overwrite existing ${col}/${targetUid}. Pass --overwrite to force.`,
      );
      process.exit(1);
    }
    docPlan.push({ col, srcRef, dstRef, data: srcSnap.data() });
  }

  const historyPlan = await planHistory(db, args.from, targetUid, args.overwrite);

  // 2. Inspect wallets from config/config.json
  console.log('\n[2/3 Cloud Wallets: wallets/{uid}]');
  const { wallets, skippedLocalOnly } = extractWalletsFromConfig(config, args.from);
  const walletDstRef = db.doc(`wallets/${targetUid}`);
  const walletDstSnap = await walletDstRef.get();

  console.log(
    `  Local wallets for "${args.from}": ${wallets.length} cloud-eligible (${wallets.map(w => w.type).join(', ') || 'none'})`,
  );
  if (skippedLocalOnly.length > 0) {
    console.log(`  Local-only (kept in config.json): ${skippedLocalOnly.join(', ')}`);
  }
  console.log(
    `  wallets/${targetUid}: ${walletDstSnap.exists ? `ALREADY EXISTS (${(walletDstSnap.data().wallets || []).length} wallets)` : 'empty'}`,
  );

  if (wallets.length > 0 && walletDstSnap.exists && !args.overwrite) {
    console.error(
      `\nRefusing to overwrite existing wallets/${targetUid}. Pass --overwrite to force.`,
    );
    process.exit(1);
  }

  // Execute Firestore writes
  if (args.dryRun) {
    console.log(`\n[dry-run] Would copy ${docPlan.length} data doc(s), ${historyPlan.length} yearly history doc(s) and upload ${wallets.length} wallet(s).`);
  } else {
    // History goes first: the copied asset doc's last_history_date assumes it is already there.
    await copyHistory(historyPlan, args.from, targetUid);

    for (const item of docPlan) {
      await item.dstRef.set(item.data);
      const check = await item.dstRef.get();
      if (!check.exists) {
        throw new Error(`Verification failed: ${item.col}/${targetUid} missing after write.`);
      }
      console.log(`  Copied & verified: ${item.col}/${args.from} -> ${item.col}/${targetUid}`);
    }

    if (wallets.length > 0) {
      await walletDstRef.set({
        wallets,
        updatedAt: Date.now(),
      });
      const checkW = await walletDstRef.get();
      if (!checkW.exists || (checkW.data().wallets || []).length !== wallets.length) {
        throw new Error(`Verification failed for wallets/${targetUid}.`);
      }
      console.log(`  Uploaded & verified: ${wallets.length} wallet(s) -> wallets/${targetUid}`);
    }

    await syncUserDirectory(db, targetUser);

    if (args.deleteOld) {
      // Deleting asset/{id} does not delete its subcollection.
      for (const item of historyPlan) {
        await item.srcRef.delete();
        console.log(`  Deleted old doc: asset/${args.from}/history/${item.year}`);
      }
      for (const item of docPlan) {
        await item.srcRef.delete();
        console.log(`  Deleted old doc: ${item.col}/${args.from}`);
      }
    } else {
      console.log('  Old Firestore docs kept intact for safe rollback (pass --delete-old to delete).');
    }
  }

  // 3. Clean up migrated entries from config/config.json
  console.log('\n[3/3 Local Config Cleanup]');
  if (args.keepLocalConfig) {
    console.log('  Skipped (--keep-local-config set).');
  } else {
    updateLocalConfig(args.from, targetUid, args.dryRun);
  }

  console.log('\nMigration complete!');
  process.exit(0);
}

main().catch((err) => {
  console.error('\nMigration failed:', err.message || err);
  process.exit(1);
});
