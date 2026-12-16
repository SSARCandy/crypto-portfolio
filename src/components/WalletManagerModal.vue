<template>
  <div class="modal" v-on:click="$emit('close')">
    <div
      class="modal-content wallet-modal"
      v-on:click="(e) => { e.stopImmediatePropagation(); }"
    >
      <div class="wallet-modal-header">
        <div class="wallet-modal-title">
          <i class="fas fa-wallet"></i>
          <span>{{ $t("manage_wallets") }}</span>
          <span v-if="!loading" class="wallet-count">({{ wallets.length }})</span>
        </div>
        <div class="wallet-modal-header-actions">
          <button
            v-if="!editingMode && !loading && availableWalletTypes.length > 0"
            v-on:click="startAdd"
            class="primary-btn"
          >
            <i class="fas fa-plus"></i> {{ $t("add_wallet") }}
          </button>
          <button v-on:click="$emit('close')" :title="$t('close')">
            <i class="fas fa-times"></i>
          </button>
        </div>
      </div>

      <div v-if="errorMsg" class="wallet-error">
        {{ errorMsg }}
      </div>

      <div v-if="loading" class="wallet-loading">
        {{ $t("loading") }}
      </div>

      <!-- Add / Edit Form -->
      <form
        v-else-if="editingMode"
        class="wallet-form"
        v-on:submit.prevent="submitForm"
      >
        <div class="form-title">
          {{ isNew ? $t("add_wallet") : $t("edit_wallet") }}
        </div>

        <div class="form-group">
          <label>{{ $t("wallet_type") }}</label>
          <select
            v-model="form.type"
            :disabled="!isNew"
            v-on:change="onTypeChange"
          >
            <option
              v-for="typeKey in selectableWalletTypes"
              :key="typeKey"
              :value="typeKey"
            >
              {{ walletSchemas[typeKey].name }} ({{ typeKey }})
            </option>
          </select>
        </div>

        <div class="form-group form-checkbox">
          <label>
            <input type="checkbox" v-model="form.enabled" />
            <span>{{ $t("wallet_enabled") }}</span>
          </label>
        </div>

        <div
          v-for="field in currentFields"
          :key="field.key"
          class="form-group"
        >
          <label>
            {{ field.label }}
            <span
              v-if="field.required && (isNew || !field.secret || !originalCredentials[field.key])"
              class="required-mark"
            >*</span>
          </label>
          <input
            :type="field.secret ? 'password' : 'text'"
            v-model="form.credentials[field.key]"
            :required="field.required && (isNew || !field.secret || !originalCredentials[field.key])"
            :placeholder="field.secret && !isNew && originalCredentials[field.key] ? $t('secret_keep_placeholder') : field.key"
            autocomplete="new-password"
            spellcheck="false"
          />
        </div>

        <div v-if="!isNew && hasSecretFields" class="secret-hint">
          {{ $t("secret_overwrite_hint") }}
        </div>

        <div class="form-actions">
          <button type="button" v-on:click="cancelEdit" :disabled="saving">
            {{ $t("cancel") }}
          </button>
          <button type="submit" class="primary-btn" :disabled="saving">
            {{ saving ? $t("saving") : $t("save") }}
          </button>
        </div>
      </form>

      <!-- Wallet List -->
      <div v-else class="wallet-list-section">
        <div v-if="wallets.length === 0" class="wallet-empty">
          <p>{{ $t("no_wallets_configured") }}</p>
          <button v-on:click="startAdd" class="primary-btn">
            <i class="fas fa-plus"></i> {{ $t("add_wallet") }}
          </button>
        </div>

        <div v-else class="wallet-list">
          <div
            v-for="item in wallets"
            :key="item.id"
            class="wallet-card"
            :class="{ 'wallet-disabled': item.enabled === false }"
          >
            <div class="wallet-card-top">
              <div class="wallet-card-meta">
                <span class="wallet-type-badge">
                  {{ getSchemaName(item.type) }}
                </span>
                <span v-if="item.enabled === false" class="wallet-status-badge">
                  {{ $t("disabled") }}
                </span>
              </div>
              <div class="wallet-card-actions">
                <button
                  type="button"
                  :disabled="saving"
                  v-on:click="toggleEnabled(item)"
                  :title="item.enabled === false ? $t('enable') : $t('disable')"
                >
                  <i
                    :class="item.enabled === false ? 'fas fa-toggle-off' : 'fas fa-toggle-on'"
                  ></i>
                </button>
                <button
                  type="button"
                  :disabled="saving"
                  v-on:click="startEdit(item)"
                  :title="$t('edit')"
                >
                  <i class="fas fa-pen"></i>
                </button>
                <button
                  type="button"
                  class="danger-btn"
                  :disabled="saving"
                  v-on:click="deleteWallet(item)"
                  :title="$t('delete')"
                >
                  <i class="fas fa-trash"></i>
                </button>
              </div>
            </div>

            <div class="wallet-card-fields">
              <div
                v-for="field in getFieldsForType(item.type)"
                :key="field.key"
                class="wallet-field-row"
              >
                <span class="field-label">{{ field.label }}:</span>
                <code>{{ maskCredential(item.credentials && item.credentials[field.key], field.secret) }}</code>
              </div>
            </div>
          </div>
        </div>

        <div class="wallet-footer-note">
          {{ $t("wallet_sync_hint") }}
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import Notify from "simple-notify";
import { doc, getDoc, setDoc } from "@firebase/firestore";
import { database } from "../common/firebase";
import {
  WALLET_SCHEMAS,
  WALLET_TYPE_LIST,
  maskValue,
  generateWalletId,
} from "../common/walletSchema";

export default {
  name: "WalletManagerModal",
  props: {
    uid: {
      type: String,
      required: true,
    },
  },
  data() {
    return {
      walletSchemas: WALLET_SCHEMAS,
      walletTypeList: WALLET_TYPE_LIST,
      wallets: [],
      loading: true,
      saving: false,
      errorMsg: "",
      editingMode: false,
      isNew: true,
      editingId: null,
      originalCredentials: {},
      form: {
        type: "binance",
        enabled: true,
        credentials: {},
      },
    };
  },
  computed: {
    availableWalletTypes() {
      const used = new Set(this.wallets.map((w) => w.type));
      return this.walletTypeList.filter((t) => !used.has(t));
    },
    selectableWalletTypes() {
      return this.isNew ? this.availableWalletTypes : this.walletTypeList;
    },
    currentFields() {
      const schema = this.walletSchemas[this.form.type];
      return schema ? schema.fields : [];
    },
    hasSecretFields() {
      return this.currentFields.some((f) => f.secret);
    },
  },
  methods: {
    getSchemaName(type) {
      return this.walletSchemas[type] ? this.walletSchemas[type].name : type;
    },
    getFieldsForType(type) {
      return this.walletSchemas[type] ? this.walletSchemas[type].fields : [];
    },
    maskCredential(value, isSecret) {
      return maskValue(value, isSecret);
    },
    notify(status, title) {
      new Notify({
        status,
        title,
        effect: "fade",
        speed: 300,
        showIcon: true,
        showCloseButton: true,
        autoclose: true,
        autotimeout: 3000,
        gap: 20,
        distance: 20,
        type: 1,
        position: "x-center top",
      });
    },
    buildEmptyCredentials(type) {
      const creds = {};
      const fields = this.getFieldsForType(type);
      for (const field of fields) {
        creds[field.key] = "";
      }
      return creds;
    },
    async loadWallets() {
      this.loading = true;
      this.errorMsg = "";
      try {
        const walletDoc = doc(database, `wallets/${this.uid}`);
        const snap = await getDoc(walletDoc);
        if (snap.exists()) {
          const data = snap.data();
          this.wallets = Array.isArray(data.wallets) ? data.wallets : [];
        } else {
          this.wallets = [];
        }
      } catch (error) {
        console.error("Failed to load wallets:", error);
        this.errorMsg = error.message || this.$t("wallet_load_failed");
      } finally {
        this.loading = false;
      }
    },
    async persistWallets(nextWallets) {
      this.saving = true;
      this.errorMsg = "";
      try {
        const walletDoc = doc(database, `wallets/${this.uid}`);
        await setDoc(walletDoc, {
          wallets: nextWallets,
          updatedAt: Date.now(),
        });
        this.wallets = nextWallets;
        this.notify("success", this.$t("saved"));
        return true;
      } catch (error) {
        console.error("Failed to save wallets:", error);
        this.errorMsg = error.message || this.$t("wallet_save_failed");
        this.notify("error", this.$t("wallet_save_failed"));
        return false;
      } finally {
        this.saving = false;
      }
    },
    startAdd() {
      if (this.availableWalletTypes.length === 0) return;
      const defaultType = this.availableWalletTypes[0];
      this.isNew = true;
      this.editingId = null;
      this.originalCredentials = {};
      this.form = {
        type: defaultType,
        enabled: true,
        credentials: this.buildEmptyCredentials(defaultType),
      };
      this.editingMode = true;
      this.errorMsg = "";
    },
    startEdit(item) {
      const creds = this.buildEmptyCredentials(item.type);
      const fields = this.getFieldsForType(item.type);
      const orig = {};
      for (const field of fields) {
        const stored =
          item.credentials && item.credentials[field.key]
            ? item.credentials[field.key]
            : "";
        orig[field.key] = stored;
        // Secret fields are write-only: never populate stored secrets into the form
        creds[field.key] = field.secret ? "" : stored;
      }
      this.isNew = false;
      this.editingId = item.id;
      this.originalCredentials = orig;
      this.form = {
        type: item.type,
        enabled: item.enabled !== false,
        credentials: creds,
      };
      this.editingMode = true;
      this.errorMsg = "";
    },
    onTypeChange() {
      this.originalCredentials = {};
      this.form.credentials = this.buildEmptyCredentials(this.form.type);
    },
    cancelEdit() {
      this.editingMode = false;
      this.originalCredentials = {};
      this.errorMsg = "";
    },
    async submitForm() {
      if (this.isNew && this.wallets.some((w) => w.type === this.form.type)) {
        this.errorMsg = this.$t("wallet_type_duplicate");
        return;
      }
      const trimmedCreds = {};
      for (const field of this.currentFields) {
        const entered = String(this.form.credentials[field.key] || "").trim();
        const existing = String(this.originalCredentials[field.key] || "").trim();
        const finalVal =
          !this.isNew && field.secret && !entered ? existing : entered;
        if (field.required && !finalVal) {
          this.errorMsg = `${field.label} is required.`;
          return;
        }
        trimmedCreds[field.key] = finalVal;
      }

      const entry = {
        id: this.isNew ? generateWalletId() : this.editingId,
        type: this.form.type,
        enabled: !!this.form.enabled,
        credentials: trimmedCreds,
      };

      const nextWallets = this.isNew
        ? [...this.wallets, entry]
        : this.wallets.map((w) => (w.id === this.editingId ? entry : w));

      const ok = await this.persistWallets(nextWallets);
      if (ok) {
        this.editingMode = false;
        this.originalCredentials = {};
      }
    },
    async toggleEnabled(item) {
      const nextWallets = this.wallets.map((w) =>
        w.id === item.id ? { ...w, enabled: w.enabled === false } : w
      );
      await this.persistWallets(nextWallets);
    },
    async deleteWallet(item) {
      const name = this.getSchemaName(item.type);
      if (!window.confirm(this.$t("confirm_delete_wallet", { name }))) {
        return;
      }
      const nextWallets = this.wallets.filter((w) => w.id !== item.id);
      await this.persistWallets(nextWallets);
    },
  },
  created() {
    this.loadWallets();
  },
};
</script>

<style scoped>
.modal {
  position: fixed;
  z-index: 1000;
  padding-top: 40px;
  padding-bottom: 40px;
  left: 0;
  top: 0;
  width: 100%;
  height: 100%;
  overflow: auto;
  background-color: rgba(0, 0, 0, 0.5);
  box-sizing: border-box;
}

.wallet-modal {
  background-color: var(--color-bg);
  color: var(--color-text);
  margin: auto;
  padding: 16px;
  border: 1px solid var(--color-border);
  width: 92%;
  max-width: 580px;
  box-sizing: border-box;
  font-size: 13px;
}

.wallet-modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--color-border);
}

.wallet-modal-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 15px;
  font-weight: bold;
}

.wallet-count {
  opacity: 0.7;
  font-weight: normal;
}

.wallet-modal-header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.wallet-error {
  margin-top: 12px;
  padding: 8px 10px;
  border: 1px solid red;
  color: red;
  font-size: 12px;
  word-break: break-word;
}

.wallet-loading,
.wallet-empty {
  text-align: center;
  padding: 28px 12px;
  opacity: 0.85;
}

.wallet-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 14px;
  max-height: 60vh;
  overflow-y: auto;
}

.wallet-card {
  border: 1px solid var(--color-border);
  padding: 10px 12px;
}

.wallet-disabled {
  opacity: 0.55;
}

.wallet-card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}

.wallet-card-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.wallet-type-badge {
  font-weight: bold;
  padding: 2px 6px;
  border: 1px solid var(--color-border);
  font-size: 12px;
}

.wallet-status-badge {
  font-size: 11px;
  opacity: 0.75;
}

.wallet-card-actions {
  display: flex;
  gap: 6px;
}

.wallet-card-fields {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
}

.wallet-field-row {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  word-break: break-all;
}

.field-label {
  opacity: 0.75;
  white-space: nowrap;
}

.wallet-footer-note {
  margin-top: 12px;
  font-size: 11px;
  opacity: 0.7;
}

.wallet-form {
  margin-top: 14px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.form-title {
  font-weight: bold;
  font-size: 14px;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.form-group label {
  font-size: 12px;
  opacity: 0.85;
}

.form-group input[type="text"],
.form-group input[type="password"],
.form-group select {
  width: 100%;
  padding: 7px 9px;
  font-family: monospace;
  font-size: 13px;
  background-color: var(--color-bg);
  color: var(--color-text);
  border: 1px solid var(--color-border);
  box-sizing: border-box;
}

.form-checkbox label {
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
}

.secret-hint {
  font-size: 11px;
  opacity: 0.75;
}

.required-mark {
  color: red;
}

.form-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 6px;
}

.primary-btn {
  font-weight: bold;
}

.danger-btn:hover {
  border-color: red;
  color: red;
}
</style>
