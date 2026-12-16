<template>
  <div class="auth-only-container">
    <div class="auth-only-card">
      <div class="auth-only-brand">Auto Portfolio</div>
      <h2 class="auth-only-title">{{ $t("auth_only_title") }}</h2>

      <template v-if="authUser">
        <div class="auth-success-icon">
          <i class="fas fa-check-circle"></i>
        </div>
        <div class="auth-success-heading">{{ $t("auth_only_done_title") }}</div>
        <p class="auth-only-desc">{{ $t("auth_only_done_desc") }}</p>

        <div class="auth-user-box">
          <div class="auth-user-name">
            {{ authUser.displayName || authUser.email }}
          </div>
          <div v-if="authUser.displayName && authUser.email" class="auth-user-email">
            {{ authUser.email }}
          </div>
        </div>

        <div class="auth-done-actions">
          <button class="auth-action-btn" v-on:click="$emit('open-portfolio')">
            {{ $t("auth_only_open_portfolio") }}
          </button>
          <button class="auth-action-btn secondary" v-on:click="$emit('sign-out')">
            {{ $t("auth_only_switch_google") }}
          </button>
        </div>
      </template>

      <template v-else>
        <p class="auth-only-desc">{{ $t("auth_only_desc") }}</p>

        <button
          class="google-auth-btn"
          :disabled="isSigningIn"
          v-on:click="$emit('sign-in-google')"
        >
          <i class="fab fa-google"></i>
          <span>{{ $t("sign_in_google") }}</span>
        </button>

        <div v-if="authError" class="auth-only-error">
          {{ authError }}
        </div>
      </template>

      <div class="auth-lang-switcher">
        <button
          v-for="lang in languages"
          :key="lang.value"
          type="button"
          class="lang-chip"
          :class="{ active: language === lang.value }"
          v-on:click="$emit('change-language', lang.value)"
        >
          {{ lang.label }}
        </button>
      </div>
    </div>
  </div>
</template>

<script>
export default {
  name: "AuthAuthorizeView",
  props: {
    authUser: Object,
    isSigningIn: Boolean,
    authError: String,
    language: String,
  },
  data() {
    return {
      languages: [
        { value: "zh", label: "中文" },
        { value: "en", label: "EN" },
        { value: "jp", label: "日本語" },
      ],
    };
  },
};
</script>

<style scoped>
.auth-only-container {
  display: flex;
  justify-content: center;
  align-items: center;
  min-height: 75vh;
  padding: 16px;
}

.auth-only-card {
  width: 100%;
  max-width: 380px;
  border: 1px solid var(--color-border);
  padding: 32px 24px;
  background-color: var(--color-bg);
  box-sizing: border-box;
  text-align: center;
}

.auth-only-brand {
  font-size: 12px;
  letter-spacing: 1px;
  text-transform: uppercase;
  opacity: 0.65;
  margin-bottom: 6px;
}

.auth-only-title {
  margin: 0 0 18px 0;
  font-size: 19px;
}

.auth-only-desc {
  margin: 0 0 22px 0;
  font-size: 13px;
  line-height: 1.6;
  opacity: 0.8;
}

.auth-success-icon {
  font-size: 42px;
  color: #2ecc71;
  margin-bottom: 12px;
}

.auth-success-heading {
  font-size: 16px;
  font-weight: bold;
  margin-bottom: 8px;
}

.auth-user-box {
  border: 1px solid var(--color-border);
  padding: 10px 12px;
  margin-bottom: 20px;
  word-break: break-all;
}

.auth-user-name {
  font-weight: bold;
  font-size: 14px;
}

.auth-user-email {
  font-size: 12px;
  opacity: 0.75;
  margin-top: 2px;
}

.google-auth-btn {
  width: 100%;
  padding: 11px 14px;
  font-size: 14px;
  font-family: monospace;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
}

.google-auth-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.auth-done-actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.auth-action-btn {
  width: 100%;
  padding: 9px 12px;
  font-size: 13px;
  font-family: monospace;
}

.auth-action-btn.secondary {
  opacity: 0.8;
}

.auth-only-error {
  margin-top: 12px;
  color: red;
  font-size: 12px;
  word-break: break-word;
}

.auth-lang-switcher {
  margin-top: 22px;
  padding-top: 14px;
  border-top: 1px solid var(--color-border);
  display: flex;
  justify-content: center;
  gap: 8px;
}

.lang-chip {
  font-size: 11px;
  padding: 3px 8px;
  font-family: monospace;
  opacity: 0.7;
}

.lang-chip.active {
  opacity: 1;
  font-weight: bold;
  background: rgba(170, 170, 170, 0.35);
}
</style>
