<template>
  <div id="main">
    <div v-if="!is_auth_only_mode" id="quick-access">
      <div style="display: flex;">
        <button
          class="setting-btn"
          v-on:click="is_setting_mode = !is_setting_mode"
        >
          <i class="fas fa-fw fa-cog"></i>
        </button>
        <button
          v-if="auth_user && !is_read_only"
          class="setting-btn"
          v-on:click="is_wallet_modal_open = true"
          :title="$t('manage_wallets')"
        >
          <i class="fas fa-fw fa-wallet"></i>
        </button>
        <button
          v-if="auth_user"
          class="setting-btn"
          :class="{ 'btn-active-accent': is_read_only }"
          v-on:click="is_friends_modal_open = true"
          :title="$t('friends')"
        >
          <i class="fas fa-fw fa-user-friends"></i>
        </button>
      </div>
      <div v-if="auth_ready && id" style="display: flex;">
        <button class="setting-btn" v-show="!is_nav_mode && !is_position_mode" v-on:click="is_exchange_chart = !is_exchange_chart">
          <i class="fas fa-fw fa-chart-pie"></i>
        </button>
        <button class="setting-btn" v-show="!is_nav_mode && !is_position_mode" v-on:click="showSummary" :title="$t('summary')">
          <i class="fas fa-fw fa-trophy"></i>
        </button>
        <button class="setting-btn" v-show="!is_nav_mode && !is_position_mode" v-on:click="is_share_mode = true" title="Share">
          <i class="fas fa-fw fa-share-alt"></i>
        </button>
        <div style="width: 20px;"></div>
        <button class="setting-btn" v-on:click="is_position_mode = !is_position_mode; is_nav_mode = false;">
          <i class="fas fa-fw fa-scroll"></i>
        </button>
        <button class="setting-btn" v-on:click="is_nav_mode = !is_nav_mode; is_position_mode = false;">
          <i class="fas fa-fw fa-chart-line"></i>
        </button>
      </div>
    </div>
    <setting
      v-if="!is_auth_only_mode"
      :is_setting_mode.sync="is_setting_mode"
      :is_dark_mode.sync="is_dark_mode"
      :is_hide_small_balance.sync="is_hide_small_balance"
      :is_perfer_return.sync="is_perfer_return"
      :is_merge_wallets.sync="is_merge_wallets"
      :is_show_nav_title.sync="is_show_nav_title"
      :language.sync="language"
      :timeframe.sync="timeframe"
      :asset_type.sync="asset_type"
      :is_relative_chart.sync="is_relative_chart"
      :benchmark_asset.sync="benchmark_asset"
      :auth_user="auth_user"
      :active_id="id"
      :is_signing_in="is_signing_in"
      v-on:sign-in-google="handleGoogleSignIn"
      v-on:sign-out="handleSignOut"
      v-on:clear-legacy-id="handleClearLegacyId"
      v-on:open-wallets="openWalletManager"
      v-on:open-friends="openFriendsModal"
    />
    <wallet-manager-modal
      v-if="!is_auth_only_mode && is_wallet_modal_open && auth_user && !is_read_only"
      :uid="auth_user.uid"
      v-on:close="is_wallet_modal_open = false"
    />
    <friends-modal
      v-if="!is_auth_only_mode && is_friends_modal_open && auth_user"
      :auth-user="auth_user"
      :viewing-friend="viewing_friend"
      v-on:select-friend="handleSelectFriend"
      v-on:close="is_friends_modal_open = false"
    />
    <div v-if="!auth_ready" class="auth-status">
      {{ $t("auth_loading") }}
    </div>
    <auth-authorize-view
      v-else-if="is_auth_only_mode"
      :auth-user="auth_user"
      :is-signing-in="is_signing_in"
      :auth-error="auth_error"
      :language="language"
      v-on:sign-in-google="handleGoogleSignIn"
      v-on:sign-out="handleSignOut"
      v-on:open-portfolio="exitAuthOnlyMode"
      v-on:change-language="(val) => { language = val; }"
    />
    <login-view
      v-else-if="!id"
      :is-signing-in="is_signing_in"
      :auth-error="auth_error"
      v-on:sign-in-google="handleGoogleSignIn"
      v-on:use-legacy-id="handleUseLegacyId"
    />
    <template v-else>
      <share-modal
        v-if="is_share_mode"
        :chart_data="chart_data"
        :nav="nav"
        :pnl_return="total_pnl_return"
        :is_dark_mode="is_dark_mode"
        v-on:close="is_share_mode = false"
      />
      <summary-modal
        v-if="is_summary_mode"
        :topGainer="summary_top_gainer"
        :topLoser="summary_top_loser"
        :timeframe="timeframe"
        :is_dark_mode="is_dark_mode"
        v-on:close="is_summary_mode = false"
      />
      <position-share-modal
        v-if="is_position_share_mode"
        :asset="position_share_data.asset"
        :wallet="position_share_data.wallet"
        :price="position_share_data.price"
        :entry="position_share_data.entry"
        :pnl_return="position_share_data.pnl_return"
        :is_dark_mode="is_dark_mode"
        v-on:close="is_position_share_mode = false"
      />
      <div v-if="is_read_only" class="viewing-friend-banner">
        <div class="viewing-friend-text">
          <i class="fas fa-eye"></i>
          <span>{{ $t("viewing_friend_label") }}:</span>
          <strong>{{ viewing_friend_name }}</strong>
          <span class="readonly-pill">{{ $t("read_only") }}</span>
        </div>
        <div class="viewing-friend-actions">
          <button v-on:click="is_friends_modal_open = true">
            {{ $t("friends") }}
          </button>
          <button v-on:click="handleSelectFriend(null)">
            {{ $t("back_to_mine") }}
          </button>
        </div>
      </div>
      <div v-if="!asset_doc_loaded" class="auth-status">
        {{ $t("loading") }}
      </div>
      <template v-else>
      <div v-if="asset_doc_loaded && !asset_doc_exists" class="empty-account-notice">
        <div>{{ $t("no_portfolio_data") }}</div>
        <div class="empty-account-hint">
          <span>{{ $t("no_portfolio_data_hint") }}</span>
          <code>{{ id }}</code>
          <button v-on:click="copyActiveId">
            {{ uid_copied ? $t("copied") : $t("copy_uid") }}
          </button>
          <button v-if="auth_user && !is_read_only" v-on:click="is_wallet_modal_open = true">
            <i class="fas fa-wallet"></i> {{ $t("manage_wallets") }}
          </button>
        </div>
      </div>
      <div v-if="asset_listen_error" class="sync-warning-banner">
        <div class="sync-warning-title">
          <i class="fas fa-exclamation-triangle"></i>
          <span>{{ $t("asset_listen_error_title") }}</span>
        </div>
        <div class="sync-warning-detail">{{ asset_listen_error }}</div>
      </div>
      <div v-if="wallet_warning_list.length > 0" class="sync-warning-banner">
        <div class="sync-warning-header">
          <div class="sync-warning-title">
            <i class="fas fa-exclamation-triangle"></i>
            <span>{{ $t("wallet_sync_warning_title") }}</span>
          </div>
          <button
            v-if="auth_user && !is_read_only && has_cloud_wallet_warning"
            class="sync-warning-action"
            v-on:click="is_wallet_modal_open = true"
          >
            <i class="fas fa-wallet"></i> {{ $t("manage_wallets") }}
          </button>
        </div>
        <ul class="sync-warning-list">
          <li
            v-for="item in wallet_warning_list"
            :key="item.wallet"
            class="sync-warning-item"
          >
            <span class="sync-warning-wallet">{{ item.displayName }}</span>
            <span class="sync-warning-status">{{ walletWarningStatusText(item) }}</span>
            <div v-if="item.message" class="sync-warning-detail">{{ item.message }}</div>
          </li>
        </ul>
      </div>
      <account-value
        v-if="is_nav_mode"
        :daily_nav="daily_nav"
        :estimate_total_cost="estimate_total_cost"
        :is_relative_chart="is_relative_chart"
        :benchmark_asset="benchmark_asset"
        :price_snapshots="nav_price_snapshots"
      />
      <position-view
        v-if="is_position_mode"
        :positions="positions"
      />
      <div v-if="!is_nav_mode && !is_position_mode">
      <pie-chart :assets="chart_data" />
      <div style="display: flex; justify-content: space-between; padding-bottom: 5px;">
        <input type="text" class="search-input" v-model="keywords" placeholder="Search...">
        <export-table :table_id="'asset'" />
      </div>
      <table id="asset">
        <tr>
          <th v-on:click="change_sortkey('tag')" v-if="should_show('tag')">
            {{ sorted_icon("tag") }}{{ $t("tag") }}
          </th>
          <th v-on:click="change_sortkey('wallet')" v-if="should_show('wallet')">
            {{ sorted_icon("wallet") }}{{ $t("wallet") }}
          </th>
          <th v-on:click="change_sortkey('asset')">
            {{ sorted_icon("asset") }}{{ $t("asset") }}
          </th>
          <th v-on:click="change_sortkey('price_changes')" v-if="should_show('price_changes')">
            {{ sorted_icon("price_changes") }}{{ timeframe }} {{ $t("price_changes") }}
          </th>
          <th v-on:click="change_sortkey('price')">
            {{ sorted_icon("price") }}{{ $t("price") }}
          </th>
          <th v-on:click="change_sortkey('entry')">
            {{ sorted_icon("entry") }}{{ $t("entry") }}
          </th>
          <th v-on:click="change_sortkey('size')">
            {{ sorted_icon("size") }}{{ $t("size") }}
          </th>
          <th v-on:click="change_sortkey('notional_value')">
            {{ sorted_icon("notional_value") }}{{ $t("notional_value") }}
          </th>
          <th v-on:click="change_sortkey('pnl')" v-if="should_show('pnl')">
            {{ sorted_icon("pnl") }}{{ $t("pnl") }}
          </th>
          <th v-on:click="change_sortkey('pnl_return')" v-if="should_show('pnl_return')">
            {{ sorted_icon("pnl_return") }}{{ $t("pnl_return") }}
          </th>
          <th v-if="screen_width > 500">{{ $t("note") }}</th>
        </tr>
        <tr
          v-for="asset in displayed_assets_table"
          v-bind:key="asset.asset+asset.wallet"
          v-show="!is_hide_small_balance || keywords !== '' || asset.size * asset.price > small_balance_threshold"
        >
          <td
            class="btn-tag"
            v-bind:style="tagcolor(userdata[symbol_key(asset.asset, asset.wallet, 'tag')])"
            v-if="should_show('tag')"
            v-on:click="!is_read_only && change_tag(symbol_key(asset.asset, asset.wallet, 'tag'))"
          >
            {{
              userdata[symbol_key(asset.asset, asset.wallet, 'tag')] !== undefined
                ? userdata[symbol_key(asset.asset, asset.wallet, 'tag')] + 1
                : ""
            }}
          </td>
          <td v-if="should_show('wallet')">
            {{ asset.wallet }}
            <span
              v-if="errored_wallet_map[asset.wallet]"
              class="wallet-stale-badge"
              v-tooltip="walletWarningTooltip(asset.wallet)"
            >
              <i class="fas fa-exclamation-triangle"></i>
            </span>
          </td>
          <td>
            {{ asset.asset }}
            <span
              v-if="!should_show('wallet') && errored_wallet_map[asset.wallet]"
              class="wallet-stale-badge"
              v-tooltip="walletWarningTooltip(asset.wallet)"
            >
              <i class="fas fa-exclamation-triangle"></i>
            </span>
          </td>
          <td v-bind:class="color(asset.price_changes)" v-if="should_show('price_changes')" style="width: 0px">
            {{ asset.price_changes | Precentage(1) }}
          </td>
          <td v-on:click="showPositionShare(asset)" style="cursor: pointer;">
            {{ asset.price | toPrecision(5) }}
          </td>
          <td class="entry-price">
            <input
              v-model.lazy="userdata[entry_k(asset.asset, asset.wallet)]"
              type="number"
              :readonly="is_read_only"
              :disabled="is_read_only"
            />
          </td>
          <td v-tooltip="asset.size.toString()">
            {{ asset.size | nFormatter(3) }}
          </td>
          <td>{{ asset.notional_value | Number(0) }}</td>
          <td v-bind:class="color(asset.pnl)" v-if="should_show('pnl')">
            {{ asset.pnl | Number(0) }}
          </td>
          <td v-bind:class="color(asset.pnl)" v-if="should_show('pnl_return')">
            {{ asset.pnl_return | Precentage(1) }}
          </td>
          <td class="entry-price" style="max-width: 200px" v-if="screen_width > 500">
            <input
              v-model="userdata[symbol_key(asset.asset, asset.wallet, 'note')]"
              :readonly="is_read_only"
              :disabled="is_read_only"
            />
          </td>
        </tr>
      </table>
      <footer style="display: flex; justify-content: space-between">
        <ul style="list-style: none; padding-left: 0">
          <li>
            {{ $t("total_unrealized_pnl") }}:
            <span v-bind:class="color(sum_pnl(assets_table))">
              {{ sum_pnl(assets_table) | Number(0) }}
            </span>
          </li>
          <li>
            {{ $t("today_pnl") }}:
            <span v-if="asset_type === 'all'" v-bind:class="color(today_pnl())">
              {{ today_pnl() | Number(0) }}
            </span>
            <span v-if="asset_type !== 'all'">
              {{ $t("today_pnl_error_msg") }}
            </span>
          </li>
          <li>
            {{ $t("estimate_total_cost") }}:
            <span>
              {{ estimate_total_cost | Number(0) }}
            </span>
          </li>
          <li><Timer :time="time" /></li>
        </ul>
        <button v-if="!is_read_only" v-on:click="save" class="save">
          {{ saved ? $t("saved") : $t("save") }}
        </button>
      </footer>
      </div>
      </template>
    </template>
  </div>
</template>

<script>
import 'floating-vue/dist/style.css';
import PieChart from "./PieChart";
import ExportTable from "./ExportTable.vue";
import Setting from "./Setting";
import Timer from "./Timer";
import LoginView from "./LoginView.vue";
import AuthAuthorizeView from "./AuthAuthorizeView.vue";
import sortBy from "lodash/sortBy";
import orderBy from "lodash/orderBy";
import sum from "lodash/sum";
import dayjs from "dayjs";
import { filters, methods } from "../common/common";
import { notify, copyToClipboard } from "../common/utils";
import { WALLET_SCHEMAS } from "../common/walletSchema";
import {
  auth,
  database,
  signInWithGoogle,
  signOutUser,
  getRedirectResult,
  onAuthStateChanged,
} from "../common/firebase";
import {
  onSnapshot,
  doc,
  collection,
  query,
  where,
  documentId,
  getDoc,
  setDoc,
} from "@firebase/firestore";

const ID_STORAGE_KEY = "portfolio_id";
const LAST_URL_KEY = "last_url";
const getIdFromUrl = () => {
  const params = new URLSearchParams(window.location.search);
  return (params.get("id") || "").trim();
};
const setUrlId = (id) => {
  const url = new URL(window.location.href);
  if (url.searchParams.get("id") === id) return;
  url.searchParams.set("id", id);
  window.history.replaceState({}, "", url.toString());
};
const isAuthOnlyUrl = () => {
  const params = new URLSearchParams(window.location.search);
  return params.has("auth");
};
const removeAuthParam = () => {
  const url = new URL(window.location.href);
  if (!url.searchParams.has("auth")) return;
  url.searchParams.delete("auth");
  window.history.replaceState({}, "", url.toString());
};
const removeUrlId = () => {
  const url = new URL(window.location.href);
  if (!url.searchParams.has("id")) return;
  url.searchParams.delete("id");
  window.history.replaceState({}, "", url.toString());
};

const CHUNK_RELOAD_KEY = "chunk_reload_attempted";
const lazyWithRetry = (loader) => () =>
  loader().catch((err) => {
    const isChunkError =
      err &&
      (err.name === "ChunkLoadError" ||
        /Loading chunk [\d\w-]+ failed/i.test(err.message || ""));
    if (isChunkError && !sessionStorage.getItem(CHUNK_RELOAD_KEY)) {
      sessionStorage.setItem(CHUNK_RELOAD_KEY, "1");
      window.location.reload();
    }
    throw err;
  });

export default {
  name: "Main",
  components: {
    PieChart,
    ExportTable,
    Setting,
    Timer,
    LoginView,
    AuthAuthorizeView,
    ShareModal: lazyWithRetry(() => import("./ShareModal.vue")),
    SummaryModal: lazyWithRetry(() => import("./SummaryModal.vue")),
    PositionShareModal: lazyWithRetry(() => import("./PositionShareModal.vue")),
    AccountValue: lazyWithRetry(() => import("./AccountValue")),
    PositionView: lazyWithRetry(() => import("./PositionView.vue")),
    WalletManagerModal: lazyWithRetry(() => import("./WalletManagerModal.vue")),
    FriendsModal: lazyWithRetry(() => import("./FriendsModal.vue")),
  },
  props: {},
  data() {
    return {
      is_auth_only_mode: isAuthOnlyUrl(),
      auth_ready: false,
      auth_user: null,
      is_signing_in: false,
      auth_error: "",
      legacy_id: "",
      loaded_id: "",
      asset_doc_loaded: false,
      asset_doc_exists: true,
      uid_copied: false,
      is_wallet_modal_open: false,
      is_friends_modal_open: false,
      viewing_friend: null,
      unsubscribeAuth: null,
      unsubscribeAsset: null,
      unsubscribePrice: null,

      keywords: '',
      time: 0,
      reported_total_cost: 0,
      assets: [],
      positions: [],
      wallet_errors: {},
      wallet_updated_at: {},
      asset_listen_error: "",
      assets_table: [],
      price_map: {},
      price_history: [],
      recent_price_snapshots: {},
      benchmark_snapshots: {},
      benchmarks_loaded: false,
      benchmarks_loading: false,
      userdata: {},
      daily_nav: [],

      saved: false,
      screen_width: 0,

      is_setting_mode: false,
      is_exchange_chart: false,
      is_nav_mode: false,
      is_position_mode: false,
      is_share_mode: false,
      is_summary_mode: false,
      summary_top_gainer: null,
      summary_top_loser: null,
      is_position_share_mode: false,
      position_share_data: {
        asset: "",
        wallet: "",
        price: 0,
        entry: 0,
        pnl_return: 0,
      },
      is_hide_small_balance: localStorage.is_hide_small_balance === "true",
      is_dark_mode: localStorage.is_dark_mode === "true",
      is_perfer_return: localStorage.is_perfer_return === "true",
      is_merge_wallets: localStorage.is_merge_wallets === "true",
      is_show_nav_title: localStorage.is_show_nav_title === "true",
      language: localStorage.language || 'en',
      timeframe: localStorage.timeframe || '1d',
      asset_type: localStorage.asset_type || 'all', //  'crypto' 'stocks' 'all'
      is_relative_chart: localStorage.is_relative_chart === "true",
      benchmark_asset: localStorage.benchmark_asset || 'none',

      sort_key: "notional_value",
      sort_order: 1, // 0: asc, 1: desc, 2: un-sorted
    };
  },
  computed: {
    displayed_assets_table() {
      if (!this.keywords) return this.assets_table;
      const kw = this.keywords.toUpperCase();
      return this.assets_table.filter(x => x.asset.toUpperCase().includes(kw));
    },
    is_read_only() {
      return Boolean(this.viewing_friend);
    },
    viewing_friend_name() {
      if (!this.viewing_friend) return "";
      return (
        this.viewing_friend.displayName ||
        this.viewing_friend.email ||
        this.viewing_friend.id
      );
    },
    title() {
      if (this.is_auth_only_mode) {
        return `Auto Portfolio - ${this.$t("auth_only_title")}`;
      }
      if (this.is_show_nav_title) {
        return `$${this.$options.filters.Number(this.nav, 0)}`;
      }
      if (this.viewing_friend) {
        return `${this.viewing_friend_name}'s Portfolio`;
      }
      if (this.auth_user) {
        const label =
          this.auth_user.displayName ||
          (this.auth_user.email ? this.auth_user.email.split("@")[0] : "My");
        return `${label}'s Portfolio`;
      }
      if (!this.id) {
        return "Asset Allocation";
      }
      return `${this.id.split(".")[0]}'s Portfolio`;
    },
    id() {
      if (this.viewing_friend) return this.viewing_friend.id;
      if (this.auth_user) return this.auth_user.uid;
      return this.legacy_id || "";
    },
    small_balance_threshold() {
      return this.nav * 0.001;
    },
    nav() {
      return sum(this.assets_table.map(asset => asset.size * asset.price));
    },
    estimate_total_cost() {
      const estimated = sum(this.assets_table.map(asset => asset.size * asset.entry));
      return Math.max(estimated, this.reported_total_cost);
    },
    chart_data() {
      if (this.is_exchange_chart) {
        return Object.values(this.assets_table.reduce((acc, { wallet, notional_value }) => {
          acc[wallet] = {
            name: wallet,
            value: (acc[wallet] ? acc[wallet].value : 0) + notional_value,
          };
          return acc;
        }, {}));

      } else if (this.is_merge_wallets) {
        return Object.values(this.assets_table.reduce((acc, { asset, notional_value }) => {
          acc[asset] = {
            name: asset,
            value: (acc[asset] ? acc[asset].value : 0) + notional_value,
          };
          return acc;
        }, {}));
      } else {
        return this.assets_table.map(asset => {
          return {
            name: asset.asset,
            value: asset.notional_value,
          };
        });
      }
    },
    total_pnl_return() {
      if (!this.estimate_total_cost) return 0;
      return this.sum_pnl(this.assets_table) / this.estimate_total_cost;
    },
    nav_price_snapshots() {
      return {
        ...this.benchmark_snapshots,
        ...this.recent_price_snapshots,
      };
    },
    wallet_warning_list() {
      const map = {};
      const rawErrors =
        this.wallet_errors && typeof this.wallet_errors === "object"
          ? this.wallet_errors
          : {};
      Object.keys(rawErrors).forEach((walletKey) => {
        const entry = rawErrors[walletKey];
        if (!entry) return;
        const wallet = entry.wallet || walletKey;
        map[wallet] = {
          wallet,
          displayName: WALLET_SCHEMAS[wallet] ? WALLET_SCHEMAS[wallet].name : wallet,
          message: entry.message || "",
          failed_at: entry.failed_at || null,
          last_success_at: entry.last_success_at || null,
          using_cached_data: Boolean(entry.using_cached_data),
          is_cloud_wallet: Boolean(WALLET_SCHEMAS[wallet]),
        };
      });
      // Backwards compatibility for legacy APP_ERROR items
      this.assets.forEach((item) => {
        if (item && item.asset === "APP_ERROR" && item.wallet && !map[item.wallet]) {
          map[item.wallet] = {
            wallet: item.wallet,
            displayName: WALLET_SCHEMAS[item.wallet]
              ? WALLET_SCHEMAS[item.wallet].name
              : item.wallet,
            message: "",
            failed_at: this.time || null,
            last_success_at: null,
            using_cached_data: false,
            is_cloud_wallet: Boolean(WALLET_SCHEMAS[item.wallet]),
          };
        }
      });
      return Object.values(map);
    },
    errored_wallet_map() {
      const map = {};
      this.wallet_warning_list.forEach((w) => {
        map[w.wallet] = w;
      });
      return map;
    },
    has_cloud_wallet_warning() {
      return this.wallet_warning_list.some((w) => w.is_cloud_wallet);
    },
  },
  filters: filters,
  methods: {
    ...methods,
    async save() {
      if (this.is_saving || !this.id || this.is_read_only) return;
      this.is_saving = true;
      try {
        const doc1 = doc(database, `config/${this.id}`);
        await setDoc(doc1, this.userdata);
        this.saved = true;
        notify('success', this.$t("saved"));
        setTimeout(() => {
          this.saved = false;
        }, 5000);
      } catch (error) {
        console.error("Failed to save config:", error);
        notify('error', error.message || "Save failed", '', 4000);
      } finally {
        this.is_saving = false;
      }
    },
    pnl(row) {
      const { asset, size, wallet } = row;
      if (!this.entry_p(asset, wallet)) return 0;
      if (!this.price_map[asset]) return 0;
      return size * (this.price_map[asset] - this.entry_p(asset, wallet));
    },
    pnl_return(row) {
      const { asset, wallet } = row;
      if (!this.entry_p(asset, wallet)) return 0;
      if (!this.price_map[asset]) return 0;
      return this.price_map[asset] / this.entry_p(asset, wallet) - 1;
    },
    sum_pnl(rows) {
      return sum(
        rows.map(({ asset, size, price, wallet }) => {
          if (!this.entry_p(asset, wallet)) return 0;
          return size * (price - this.entry_p(asset, wallet));
        })
      );
    },
    today_pnl() {
      if (this.daily_nav.length < 2) return 0;
      return this.nav - this.daily_nav[this.daily_nav.length - 2][1];
    },
    tagcolor(idx) {
      const color = [
        "#4059FB",
        "#FF0000",
        "#00EE00",
        "#F1F605",
        "#0EE5E4",
        "#E65CA8",
        "#757673",
        "#F99700",
      ];
      return {
        backgroundColor: color[idx],
      };
    },
    should_show(col) {
      if (this.screen_width > 500) return true;
      if (this.is_perfer_return) return col === "pnl_return";
      return col === "pnl";
    },
    sorted_icon(k) {
      if (k !== this.sort_key) return "";
      if (this.sort_order === 2) return "";
      return this.sort_order === 1 ? "↓" : "↑";
    },
    change_sortkey(k) {
      if (k === this.sort_key) {
        this.sort_order = (this.sort_order + 1) % 2;
      } else {
        this.sort_key = k;
      }
      this.update_assets_table();
    },
    change_tag(k) {
      if (this.is_read_only) return;
      this.sort_order = 2;
      if (this.userdata[k] === undefined) {
        this.$set(this.userdata, k, 0);
        return;
      }
      this.userdata[k] = (this.userdata[k] + 1) % 9;
      if (this.userdata[k] == 8) {
        this.$delete(this.userdata, k);
      }
    },
    showSummary() {
      if (this.price_history.length < 2) return;
      const tf = parseInt(this.timeframe) + 1;
      const prevIdx = Math.max(0, this.price_history.length - tf);
      const prev = this.price_history[prevIdx];

      const summary = this.assets_table
        .map((asset) => {
          const p_now = this.price_map[asset.asset];
          const p_prev = prev[asset.asset];
          if (p_now === undefined || p_prev === undefined) return null;
          const pnl_change = (p_now - p_prev) * asset.size;
          return {
            asset: asset.asset,
            wallet: asset.wallet,
            pnl_change,
          };
        })
        .filter((x) => x !== null);

      if (summary.length === 0) return;

      const sorted = summary.sort((a, b) => b.pnl_change - a.pnl_change);
      this.summary_top_gainer = sorted.slice(0, 3);
      this.summary_top_loser = sorted.slice(-3).reverse();
      this.is_summary_mode = true;
    },
    assets_chages(symbol) {
      if (this.price_history.length === 0) return NaN;
      const tf = parseInt(this.timeframe) + 1;
      const prev = this.price_history.slice(-tf)[0];
      return (this.price_map[symbol] - prev[symbol]) / prev[symbol];
    },
    showPositionShare(asset) {
      this.position_share_data = {
        asset: asset.asset,
        wallet: asset.wallet,
        price: asset.price,
        entry: asset.entry,
        pnl_return: asset.pnl_return,
      };
      this.is_position_share_mode = true;
    },
    formatSyncTime(ts) {
      if (!ts) return "";
      return dayjs(ts).format("MM-DD HH:mm");
    },
    walletWarningStatusText(item) {
      if (!item) return "";
      if (item.using_cached_data) {
        if (item.last_success_at) {
          return this.$t("wallet_warning_cached_with_time", {
            time: this.formatSyncTime(item.last_success_at),
          });
        }
        return this.$t("wallet_warning_cached_no_time");
      }
      return this.$t("wallet_warning_no_history");
    },
    walletWarningTooltip(wallet) {
      const item = this.errored_wallet_map[wallet];
      if (!item) return "";
      const status = this.walletWarningStatusText(item);
      return item.message ? `${item.displayName}: ${status} (${item.message})` : `${item.displayName}: ${status}`;
    },
    update_assets_table() {
      const stock_types = ['firstrade', 'ibkr'];
      const res = this.assets
        .filter((x) => x && x.asset !== "APP_ERROR")
        .map((x) => {
          const price = this.price_map[x.asset] || 0;
          return {
            ...x,
            tag: this.userdata[this.symbol_key(x.asset, x.wallet, 'tag')],
            price,
            price_changes: this.assets_chages(x.asset),
            notional_value: price * x.size,
            entry: this.entry_p(x.asset, x.wallet),
            pnl: this.pnl(x),
            pnl_return: this.pnl_return(x),
          };
        })
        .filter(x => {
          return this.asset_type === 'all' ? true :
            this.asset_type === 'stocks'
              ? stock_types.includes(x.wallet)
              : !stock_types.includes(x.wallet);
        });
      this.assets_table = orderBy(
        res,
        this.sort_key,
        this.sort_order === 1 ? "desc" : "asc"
      );
      document.title = this.title;
    },
    symbol_key(token, wallet, type) {
      return wallet !== 'binance' ? `${token}-${wallet}-${type}` : `${token}-${type}`;
    },
    entry_k(token, wallet) {
      return wallet !== 'binance' ? `${token}-${wallet}` : `${token}`;
    },
    entry_p(token, wallet) {
      const k = wallet !== 'binance' ? `${token}-${wallet}` : `${token}`;
      return this.userdata[k] || 0;
    },
    async loadData() {
      if (!this.id) return;
      const targetId = this.id;
      const configDoc = doc(database, `config/${targetId}`);
      const dailyNavDoc = doc(database, `nav/${targetId}`);

      const [config, dailyNav] = await Promise.all([
        getDoc(configDoc),
        getDoc(dailyNavDoc),
      ]);
      if (this.id !== targetId) return;
      this.userdata = config.exists() ? config.data() : {};
      this.daily_nav = dailyNav.exists()
        ? sortBy(Object.entries(dailyNav.data()), (o) => o[0])
        : [];
      this.update_assets_table();
    },
    subscribeToAssetChanges() {
      if (this.unsubscribeAsset) {
        this.unsubscribeAsset();
        this.unsubscribeAsset = null;
      }
      if (!this.id) return;
      const targetId = this.id;
      const d = doc(database, `asset/${targetId}`);
      this.unsubscribeAsset = onSnapshot(
        d,
        (asset) => {
          if (this.id !== targetId) return;
          this.asset_doc_loaded = true;
          this.asset_listen_error = "";
          if (!asset.exists()) {
            this.asset_doc_exists = false;
            this.assets = [];
            this.positions = [];
            this.wallet_errors = {};
            this.wallet_updated_at = {};
            this.update_assets_table();
            return;
          }
          this.asset_doc_exists = true;
          const {
            time,
            data,
            positions,
            estimate_total_cost,
            wallet_errors,
            wallet_updated_at,
          } = asset.data();
          this.time = time || 0;
          this.reported_total_cost = estimate_total_cost || 0;
          this.assets = data || [];
          this.positions = positions || [];
          this.wallet_errors = wallet_errors || {};
          this.wallet_updated_at = wallet_updated_at || {};
          this.update_assets_table();
        },
        (error) => {
          console.error("Error subscribing to asset changes:", error);
          this.asset_doc_loaded = true;
          this.asset_listen_error =
            (error && error.message) || this.$t("asset_listen_error_fallback");
        }
      );
    },
    subscribeToPriceChanges() {
      if (this.unsubscribePrice) return;
      // Only fetch the latest ~35 daily snapshots (max timeframe is 30d)
      const cutoffDate = new Date(Date.now() - 35 * 24 * 3600 * 1000)
        .toISOString()
        .slice(0, 10);
      const snapshotsQuery = query(
        collection(database, "price/history/snapshots"),
        where(documentId(), ">=", cutoffDate)
      );
      this.unsubscribePrice = onSnapshot(
        snapshotsQuery,
        (snapshotQuery) => {
          if (snapshotQuery.empty) {
            console.log("No snapshots found");
            return;
          }

          const recentEntries = [];
          snapshotQuery.forEach((docSnap) => {
            recentEntries.push([docSnap.id, docSnap.data()]);
          });
          recentEntries.sort(([a], [b]) => a.localeCompare(b));

          this.recent_price_snapshots = Object.fromEntries(recentEntries);
          this.price_history = recentEntries.map(([, value]) => value);
          this.price_map = this.price_history[this.price_history.length - 1] || {};
          this.update_assets_table();
        },
        (error) => {
          console.error("Error subscribing to price changes:", error);
        }
      );
    },
    async loadBenchmarkPricesIfNeeded() {
      if (this.benchmarks_loaded || this.benchmarks_loading) return;
      if (!this.is_nav_mode || !this.benchmark_asset || this.benchmark_asset === 'none') {
        return;
      }
      this.benchmarks_loading = true;
      try {
        const snap = await getDoc(doc(database, "price/benchmarks"));
        if (snap.exists()) {
          this.benchmark_snapshots = snap.data();
          this.benchmarks_loaded = true;
        }
      } catch (error) {
        console.error("Failed to load benchmark prices:", error);
      } finally {
        this.benchmarks_loading = false;
      }
    },
    resetPortfolioState() {
      if (this.unsubscribeAsset) {
        this.unsubscribeAsset();
        this.unsubscribeAsset = null;
      }
      this.loaded_id = "";
      this.time = 0;
      this.reported_total_cost = 0;
      this.assets = [];
      this.positions = [];
      this.wallet_errors = {};
      this.wallet_updated_at = {};
      this.asset_listen_error = "";
      this.assets_table = [];
      this.userdata = {};
      this.daily_nav = [];
      this.asset_doc_loaded = false;
      this.asset_doc_exists = true;
      this.is_nav_mode = false;
      this.is_position_mode = false;
      document.title = this.title;
    },
    async activatePortfolio(targetId) {
      if (!targetId) {
        this.resetPortfolioState();
        return;
      }
      if (this.loaded_id === targetId && this.unsubscribeAsset) {
        return;
      }
      this.resetPortfolioState();
      this.loaded_id = targetId;
      // Fire asset listener, price listener, and config/nav reads in parallel
      this.subscribeToAssetChanges();
      this.subscribeToPriceChanges();
      try {
        await this.loadData();
      } catch (error) {
        console.error("Error activating portfolio:", error);
      }
    },
    clearLegacySession() {
      this.legacy_id = "";
      localStorage.removeItem(ID_STORAGE_KEY);
      localStorage.removeItem(LAST_URL_KEY);
      removeUrlId();
    },
    async syncUserProfile(user) {
      if (!user || !user.uid) return;
      const profile = {
        uid: user.uid,
        email: user.email || "",
        displayName: user.displayName || "",
        photoURL: user.photoURL || "",
        updatedAt: Date.now(),
      };
      try {
        await setDoc(doc(database, `users/${user.uid}`), profile, { merge: true });
        if (user.email) {
          const emailKey = user.email.trim().toLowerCase();
          await setDoc(
            doc(database, `userByEmail/${emailKey}`),
            {
              uid: user.uid,
              email: user.email,
              displayName: user.displayName || "",
              updatedAt: Date.now(),
            },
            { merge: true }
          );
        }
      } catch (error) {
        console.warn("User profile directory sync skipped:", error);
      }
    },
    async handleAuthStateChange(user) {
      this.auth_user = user
        ? {
            uid: user.uid,
            email: user.email,
            displayName: user.displayName,
            photoURL: user.photoURL,
          }
        : null;
      this.auth_ready = true;
      this.auth_error = "";

      if (user) {
        this.syncUserProfile(user);
      } else {
        this.viewing_friend = null;
        this.is_friends_modal_open = false;
      }

      if (this.is_auth_only_mode) {
        document.title = this.title;
        return;
      }

      if (user) {
        this.clearLegacySession();
        const targetId = this.viewing_friend ? this.viewing_friend.id : user.uid;
        await this.activatePortfolio(targetId);
        return;
      }

      const urlId = getIdFromUrl();
      const storedId = (localStorage.getItem(ID_STORAGE_KEY) || "").trim();
      const fallbackId = urlId || storedId;
      if (fallbackId) {
        this.legacy_id = fallbackId;
        localStorage.setItem(ID_STORAGE_KEY, fallbackId);
        setUrlId(fallbackId);
        await this.activatePortfolio(fallbackId);
      } else {
        this.legacy_id = "";
        this.resetPortfolioState();
      }
    },
    formatAuthError(error) {
      if (!error) return this.$t("sign_in_failed");
      return error.message || error.code || this.$t("sign_in_failed");
    },
    async handleGoogleSignIn() {
      if (this.is_signing_in) return;
      this.is_signing_in = true;
      this.auth_error = "";
      try {
        await signInWithGoogle();
        this.is_setting_mode = false;
      } catch (error) {
        if (
          error &&
          (error.code === "auth/popup-closed-by-user" ||
            error.code === "auth/cancelled-popup-request")
        ) {
          return;
        }
        console.error("Google sign-in failed:", error);
        this.auth_error = this.formatAuthError(error);
        notify('error', this.$t("sign_in_failed"), this.auth_error, 5000);
      } finally {
        this.is_signing_in = false;
      }
    },
    openWalletManager() {
      this.is_setting_mode = false;
      if (!this.auth_user || this.is_read_only) return;
      this.is_wallet_modal_open = true;
    },
    openFriendsModal() {
      this.is_setting_mode = false;
      if (!this.auth_user) return;
      this.is_friends_modal_open = true;
    },
    async handleSelectFriend(friend) {
      this.viewing_friend = friend || null;
      const targetId = friend
        ? friend.id
        : this.auth_user
          ? this.auth_user.uid
          : "";
      await this.activatePortfolio(targetId);
    },
    async exitAuthOnlyMode() {
      removeAuthParam();
      this.is_auth_only_mode = false;
      if (this.auth_user) {
        this.clearLegacySession();
        await this.activatePortfolio(this.auth_user.uid);
      } else {
        this.resetPortfolioState();
      }
    },
    async handleSignOut() {
      try {
        this.is_setting_mode = false;
        this.is_wallet_modal_open = false;
        this.is_friends_modal_open = false;
        this.viewing_friend = null;
        if (!this.is_auth_only_mode) {
          this.clearLegacySession();
          this.resetPortfolioState();
        }
        await signOutUser();
      } catch (error) {
        console.error("Sign-out failed:", error);
      }
    },
    async handleUseLegacyId(legacyId) {
      const trimmed = (legacyId || "").trim();
      if (!trimmed) return;
      this.legacy_id = trimmed;
      localStorage.setItem(ID_STORAGE_KEY, trimmed);
      setUrlId(trimmed);
      await this.activatePortfolio(trimmed);
    },
    handleClearLegacyId() {
      this.is_setting_mode = false;
      this.clearLegacySession();
      this.resetPortfolioState();
    },
    async copyActiveId() {
      if (!this.id) return;
      try {
        await copyToClipboard(this.id);
        this.uid_copied = true;
        setTimeout(() => {
          this.uid_copied = false;
        }, 2000);
      } catch (e) {
        console.error("Failed to copy UID:", e);
      }
    },
  },
  watch: {
    is_dark_mode: function (val) {
      localStorage.is_dark_mode = val;
      document.documentElement.setAttribute(
        "data-theme",
        val ? "dark" : "light"
      );
    },
    is_hide_small_balance: function (val) {
      localStorage.is_hide_small_balance = val;
    },
    is_perfer_return: function (val) {
      localStorage.is_perfer_return = val;
    },
    is_merge_wallets: function (val) {
      localStorage.is_merge_wallets = val;
    },
    is_show_nav_title: function (val) {
      localStorage.is_show_nav_title = val;
      document.title = this.title;
    },
    language: function (val) {
      localStorage.language = val;
      this.$i18n.locale = val;
      document.title = this.title;
    },
    timeframe: function (val) {
      localStorage.timeframe = val;
      this.update_assets_table();
    },
    asset_type: function (val) {
      localStorage.asset_type = val;
      this.update_assets_table();
    },
    is_relative_chart: function (val) {
      localStorage.is_relative_chart = val;
    },
    is_nav_mode: function (val) {
      if (val) {
        this.loadBenchmarkPricesIfNeeded();
      }
    },
    benchmark_asset: function (val) {
      localStorage.benchmark_asset = val;
      this.loadBenchmarkPricesIfNeeded();
    }
  },
  mounted() {
    sessionStorage.removeItem(CHUNK_RELOAD_KEY);
    this.screen_width =
      window.innerWidth > 0 ? window.innerWidth : screen.width;

    document.documentElement.setAttribute(
      "data-theme",
      this.is_dark_mode ? "dark" : "light"
    );
  },
  created() {
    if (
      this.is_auth_only_mode &&
      !localStorage.language &&
      typeof navigator !== "undefined" &&
      navigator.language
    ) {
      const lang = navigator.language.toLowerCase();
      if (lang.startsWith("zh")) this.language = "zh";
      else if (lang.startsWith("ja")) this.language = "jp";
    }
    this.$i18n.locale = this.language;
    if (this.is_auth_only_mode) {
      document.title = this.title;
    } else {
      // Price snapshots are public; start fetching in parallel with auth check
      this.subscribeToPriceChanges();
    }

    getRedirectResult(auth).catch((error) => {
      console.error("Google redirect sign-in failed:", error);
      this.auth_error = this.formatAuthError(error);
    });

    this.unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      this.handleAuthStateChange(user);
    });
  },
  beforeDestroy() {
    if (this.unsubscribeAuth) {
      this.unsubscribeAuth();
      this.unsubscribeAuth = null;
    }
    if (this.unsubscribeAsset) {
      this.unsubscribeAsset();
      this.unsubscribeAsset = null;
    }
    if (this.unsubscribePrice) {
      this.unsubscribePrice();
      this.unsubscribePrice = null;
    }
  },
};
</script>

<!-- Add "scoped" attribute to limit CSS to this component only -->
<style>
:root {
  --color-bg: #fff;
  --color-text: #000;
  --color-border: #ddd;
}

:root[data-theme="dark"] {
  --color-bg: #1c1c1c;
  --color-text: #eee;
  --color-border: #777;
}

body {
  font-family: monospace;
  background-color: var(--color-bg);
  color: var(--color-text);
}

.highcharts-background {
  fill: var(--color-bg) !important;
}

.highcharts-title {
  fill: var(--color-text) !important;
}

.highcharts-data-label text {
  fill: var(--color-text) !important;
}

.highcharts-text-outline {
  fill: var(--color-bg) !important;
  stroke-width: 0px;
}

.highcharts-point {
  stroke-width: 1px;
  stroke-opacity: 0.7;
}

.highcharts-credits {
  display: none;
}

.highcharts-legend-item text {
  color: var(--color-text) !important;
  fill: var(--color-text) !important;
}

#main {
  font-family: monospace;
  max-width: 1000px;
  margin: 0 auto;
}

table {
  border-collapse: collapse;
  width: 100%;
  font-size: 12px;
  white-space: nowrap;
}

th,
td {
  padding: 4px;
  text-align: right;
  border: 1px solid var(--color-border);
}

tr:hover {
  background-color: #eee;
}

[data-theme="dark"] tr:hover {
  background-color: #333;
}

.sell {
  color: red;
  font-weight: 700;
}

.buy {
  color: green;
  font-weight: 700;
}

input {
  position: relative;
  vertical-align: middle;
}

.entry-price {
  max-width: 75px;
}

.entry-price>input {
  font-size: 12px;
  width: 100%;
  text-align: right;
  font-family: monospace;
  background-color: var(--color-bg);
  border: var(--color-bg);
  color: var(--color-text);
  border-style: hidden;
  box-sizing: border-box;
}

/* Chrome, Safari, Edge, Opera */
input::-webkit-outer-spin-button,
input::-webkit-inner-spin-button {
  -webkit-appearance: none;
  margin: 0;
}

/* Firefox */
input[type="number"] {
  -moz-appearance: textfield;
}

.save {
  float: right;
  width: 100px;
}

#quick-access {
  display: flex;
  justify-content: space-between;
  height: 35.5px;
}

.setting-btn {
  width: 40px;
  justify-content: space-around;
  font-size: 18px;
  z-index: 999;
  display: flex;
  align-items: center;
}

footer {
  padding-top: 10px;
  padding-bottom: 10px;
}

button {
  background: initial;
  border: var(--color-border) 2px solid;
  border-radius: 2px;
  color: var(--color-text);
  cursor: pointer;
}

button:hover {
  background-color: rgba(170, 170, 170, 0.603);
}

.fas {
  vertical-align: middle;
}

.btn-tag {
  width: 27px;
  text-align: center;
}

.search-input {
  font-size: 16px;
  width: 40%;
  font-family: monospace;
  border-style: hidden;
  border-bottom: solid 1px;
  border-color: var(--color-border);
  background-color: var(--color-bg);
  color: var(--color-text);
}

.auth-status {
  text-align: center;
  padding: 40px 16px;
  font-size: 14px;
  opacity: 0.75;
}

.empty-account-notice {
  margin: 16px 0;
  padding: 14px 16px;
  border: 1px solid var(--color-border);
  font-size: 13px;
  line-height: 1.6;
}

.empty-account-hint {
  margin-top: 8px;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  word-break: break-all;
}

.viewing-friend-banner {
  margin: 10px 0 6px 0;
  padding: 8px 12px;
  border: 1px solid #2196f3;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  font-size: 13px;
}

.viewing-friend-text {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.readonly-pill {
  font-size: 11px;
  padding: 1px 6px;
  border: 1px solid #2196f3;
  color: #2196f3;
}

.viewing-friend-actions {
  display: flex;
  gap: 6px;
}

.btn-active-accent {
  border-color: #2196f3;
  color: #2196f3;
}

.sync-warning-banner {
  margin: 10px 0;
  padding: 10px 12px;
  border: 1px solid #d97706;
  background-color: rgba(245, 158, 11, 0.1);
  font-size: 12px;
  line-height: 1.5;
}

[data-theme="dark"] .sync-warning-banner {
  border-color: #f59e0b;
  background-color: rgba(245, 158, 11, 0.14);
}

.sync-warning-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.sync-warning-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-weight: 700;
  color: #b45309;
}

[data-theme="dark"] .sync-warning-title {
  color: #fbbf24;
}

.sync-warning-action {
  font-size: 11px;
  padding: 2px 8px;
  border-width: 1px;
  border-color: #d97706;
}

.sync-warning-list {
  margin: 6px 0 0 0;
  padding-left: 18px;
}

.sync-warning-item {
  margin-top: 4px;
}

.sync-warning-wallet {
  font-weight: 700;
  margin-right: 6px;
}

.sync-warning-status {
  opacity: 0.9;
}

.sync-warning-detail {
  margin-top: 2px;
  font-size: 11px;
  opacity: 0.75;
  word-break: break-word;
}

.wallet-stale-badge {
  color: #d97706;
  margin-left: 4px;
  cursor: help;
}

[data-theme="dark"] .wallet-stale-badge {
  color: #fbbf24;
}
</style>
