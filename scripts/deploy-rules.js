const fs = require('fs');
const path = require('path');
const { getSecurityRules } = require('firebase-admin/security-rules');
const { getAdminFirestore } = require('../lib/firebaseAdmin');

const RULES_PATH = path.resolve(__dirname, '..', 'firestore.rules');

async function main() {
  getAdminFirestore();
  const source = fs.readFileSync(RULES_PATH, 'utf8');
  const ruleset = await getSecurityRules().releaseFirestoreRulesetFromSource(source);
  console.log(`Published firestore.rules -> ruleset ${ruleset.name} (${ruleset.createTime})`);
  process.exit(0);
}

main().catch((err) => {
  console.error('Failed to publish firestore.rules:', err.message || err);
  process.exit(1);
});
