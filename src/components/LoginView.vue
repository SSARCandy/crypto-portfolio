<template>
  <div class="login-container">
    <div class="login-card">
      <h2 class="login-title">Asset Allocation</h2>
      <p class="login-subtitle">{{ $t("login_subtitle") }}</p>

      <button
        class="google-btn"
        :disabled="isSigningIn"
        v-on:click="$emit('sign-in-google')"
      >
        <i class="fab fa-google"></i>
        <span>{{ $t("sign_in_google") }}</span>
      </button>

      <div v-if="authError" class="login-error">
        {{ authError }}
      </div>

      <div class="login-divider">
        <span>{{ $t("or") }}</span>
      </div>

      <form class="legacy-form" v-on:submit.prevent="submitLegacyId">
        <input
          type="text"
          v-model="legacyInput"
          :placeholder="$t('legacy_id_placeholder')"
          class="legacy-input"
          autocomplete="off"
        />
        <button type="submit" class="legacy-btn" :disabled="!legacyInput.trim()">
          {{ $t("continue_legacy") }}
        </button>
      </form>
    </div>
  </div>
</template>

<script>
export default {
  name: "LoginView",
  props: {
    isSigningIn: Boolean,
    authError: String,
  },
  data() {
    return {
      legacyInput: "",
    };
  },
  methods: {
    submitLegacyId() {
      const trimmed = this.legacyInput.trim();
      if (!trimmed) return;
      this.$emit("use-legacy-id", trimmed);
    },
  },
};
</script>

<style scoped>
.login-container {
  display: flex;
  justify-content: center;
  align-items: center;
  min-height: 75vh;
  padding: 16px;
}

.login-card {
  width: 100%;
  max-width: 360px;
  border: 1px solid var(--color-border);
  padding: 28px 24px;
  background-color: var(--color-bg);
  box-sizing: border-box;
  text-align: center;
}

.login-title {
  margin: 0 0 8px 0;
  font-size: 20px;
}

.login-subtitle {
  margin: 0 0 24px 0;
  font-size: 13px;
  opacity: 0.75;
}

.google-btn {
  width: 100%;
  padding: 10px 14px;
  font-size: 14px;
  font-family: monospace;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
}

.google-btn:disabled,
.legacy-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.login-error {
  margin-top: 12px;
  color: red;
  font-size: 12px;
  word-break: break-word;
}

.login-divider {
  display: flex;
  align-items: center;
  margin: 22px 0;
  font-size: 12px;
  opacity: 0.65;
}

.login-divider::before,
.login-divider::after {
  content: "";
  flex: 1;
  border-bottom: 1px solid var(--color-border);
}

.login-divider span {
  padding: 0 10px;
}

.legacy-form {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.legacy-input {
  width: 100%;
  padding: 8px 10px;
  font-size: 13px;
  font-family: monospace;
  background-color: var(--color-bg);
  color: var(--color-text);
  border: 1px solid var(--color-border);
  box-sizing: border-box;
}

.legacy-btn {
  width: 100%;
  padding: 8px 12px;
  font-size: 13px;
  font-family: monospace;
}
</style>
