<template>
  <div class="modal" v-on:click="$emit('close')">
    <div
      class="modal-content friends-modal"
      v-on:click="(e) => { e.stopImmediatePropagation(); }"
    >
      <div class="friends-header">
        <div class="friends-title">
          <i class="fas fa-user-friends"></i>
          <span>{{ $t("friends") }}</span>
          <span v-if="!loading" class="friends-count">({{ friends.length }})</span>
        </div>
        <button v-on:click="$emit('close')" :title="$t('close')">
          <i class="fas fa-times"></i>
        </button>
      </div>

      <form class="add-friend-form" v-on:submit.prevent="addFriend">
        <input
          type="text"
          v-model="friendInput"
          :placeholder="$t('friend_input_placeholder')"
          :disabled="adding"
          autocomplete="off"
          spellcheck="false"
        />
        <button type="submit" :disabled="adding || !friendInput.trim()">
          <i class="fas fa-user-plus"></i>
          {{ adding ? $t("saving") : $t("add_friend") }}
        </button>
      </form>

      <div v-if="errorMsg" class="friends-error">
        {{ errorMsg }}
      </div>

      <div v-if="loading" class="friends-loading">
        {{ $t("loading") }}
      </div>

      <div v-else class="friends-list">
        <!-- Self account row -->
        <div
          class="friend-row"
          :class="{ active: !viewingFriend }"
          v-on:click="selectSelf"
        >
          <div class="friend-info">
            <div class="friend-name">
              {{ authUser.displayName || authUser.email }}
              <span class="badge">{{ $t("my_account") }}</span>
              <span v-if="!viewingFriend" class="badge active-badge">
                {{ $t("viewing") }}
              </span>
            </div>
            <div v-if="authUser.email" class="friend-sub">
              {{ authUser.email }}
            </div>
          </div>
        </div>

        <!-- Friends rows -->
        <div v-if="friends.length === 0" class="friends-empty">
          {{ $t("no_friends_yet") }}
        </div>

        <div
          v-for="friend in friends"
          :key="friend.id"
          class="friend-row"
          :class="{ active: viewingFriend && viewingFriend.id === friend.id }"
          v-on:click="selectFriend(friend)"
        >
          <div class="friend-info">
            <div class="friend-name">
              {{ friend.displayName || friend.email || friend.id }}
              <span
                v-if="viewingFriend && viewingFriend.id === friend.id"
                class="badge active-badge"
              >
                {{ $t("viewing") }}
              </span>
            </div>
            <div class="friend-sub">
              {{ friend.email || friend.id }}
            </div>
          </div>
          <div class="friend-actions" v-on:click.stop>
            <button
              type="button"
              class="danger-btn"
              v-on:click="removeFriend(friend)"
              :title="$t('remove_friend')"
            >
              <i class="fas fa-trash"></i>
            </button>
          </div>
        </div>
      </div>

      <div class="friends-footer-note">
        {{ $t("friend_readonly_hint") }}
      </div>
    </div>
  </div>
</template>

<script>
import Notify from "simple-notify";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
} from "@firebase/firestore";
import { database } from "../common/firebase";

export default {
  name: "FriendsModal",
  props: {
    authUser: {
      type: Object,
      required: true,
    },
    viewingFriend: {
      type: Object,
      default: null,
    },
  },
  data() {
    return {
      friends: [],
      loading: true,
      adding: false,
      friendInput: "",
      errorMsg: "",
    };
  },
  methods: {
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
    async loadFriends() {
      this.loading = true;
      this.errorMsg = "";
      try {
        const friendsCol = collection(
          database,
          `users/${this.authUser.uid}/friends`
        );
        const snap = await getDocs(friendsCol);
        const list = [];
        snap.forEach((docSnap) => {
          list.push({
            id: docSnap.id,
            ...docSnap.data(),
          });
        });
        list.sort((a, b) => (a.addedAt || 0) - (b.addedAt || 0));
        this.friends = list;
      } catch (error) {
        console.error("Failed to load friends:", error);
        this.errorMsg = error.message || this.$t("friend_load_failed");
      } finally {
        this.loading = false;
      }
    },
    async resolveAccount(rawInput) {
      const input = rawInput.trim();
      if (!input) return null;

      // 1. Lookup by exact Google email
      if (input.includes("@")) {
        const emailKey = input.toLowerCase();
        const emailSnap = await getDoc(doc(database, `userByEmail/${emailKey}`));
        if (!emailSnap.exists()) {
          return null;
        }
        const data = emailSnap.data();
        return {
          id: data.uid,
          email: data.email || emailKey,
          displayName: data.displayName || "",
        };
      }

      // 2. Lookup by Firebase UID in users/{uid}
      const userSnap = await getDoc(doc(database, `users/${input}`));
      if (userSnap.exists()) {
        const data = userSnap.data();
        return {
          id: input,
          email: data.email || "",
          displayName: data.displayName || "",
        };
      }

      // 3. Fallback: direct asset/{id} check (supports legacy IDs or unindexed UIDs)
      const assetSnap = await getDoc(doc(database, `asset/${input}`));
      if (assetSnap.exists()) {
        return {
          id: input,
          email: "",
          displayName: input.includes(".") ? input.split(".")[0] : input,
        };
      }

      return null;
    },
    async addFriend() {
      const raw = this.friendInput.trim();
      if (!raw || this.adding) return;
      this.adding = true;
      this.errorMsg = "";
      try {
        const target = await this.resolveAccount(raw);
        if (!target) {
          this.errorMsg = this.$t("friend_not_found");
          return;
        }
        if (target.id === this.authUser.uid) {
          this.errorMsg = this.$t("friend_cannot_add_self");
          return;
        }

        const record = {
          id: target.id,
          email: target.email || "",
          displayName: target.displayName || "",
          addedAt: Date.now(),
        };
        await setDoc(
          doc(database, `users/${this.authUser.uid}/friends/${target.id}`),
          record
        );
        const existingIdx = this.friends.findIndex((f) => f.id === target.id);
        if (existingIdx >= 0) {
          this.$set(this.friends, existingIdx, record);
        } else {
          this.friends.push(record);
        }
        this.friendInput = "";
        this.notify("success", this.$t("friend_added"));
      } catch (error) {
        console.error("Failed to add friend:", error);
        this.errorMsg = error.message || this.$t("friend_add_failed");
      } finally {
        this.adding = false;
      }
    },
    async removeFriend(friend) {
      const name = friend.displayName || friend.email || friend.id;
      if (!window.confirm(this.$t("confirm_remove_friend", { name }))) {
        return;
      }
      try {
        await deleteDoc(
          doc(database, `users/${this.authUser.uid}/friends/${friend.id}`)
        );
        this.friends = this.friends.filter((f) => f.id !== friend.id);
        if (this.viewingFriend && this.viewingFriend.id === friend.id) {
          this.$emit("select-friend", null);
        }
        this.notify("success", this.$t("friend_removed"));
      } catch (error) {
        console.error("Failed to remove friend:", error);
        this.errorMsg = error.message || this.$t("friend_remove_failed");
      }
    },
    selectSelf() {
      this.$emit("select-friend", null);
      this.$emit("close");
    },
    selectFriend(friend) {
      this.$emit("select-friend", friend);
      this.$emit("close");
    },
  },
  created() {
    this.loadFriends();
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

.friends-modal {
  background-color: var(--color-bg);
  color: var(--color-text);
  margin: auto;
  padding: 16px;
  border: 1px solid var(--color-border);
  width: 92%;
  max-width: 520px;
  box-sizing: border-box;
  font-size: 13px;
}

.friends-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--color-border);
}

.friends-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 15px;
  font-weight: bold;
}

.friends-count {
  opacity: 0.7;
  font-weight: normal;
}

.add-friend-form {
  display: flex;
  gap: 8px;
  margin-top: 14px;
}

.add-friend-form input {
  flex: 1;
  padding: 7px 9px;
  font-family: monospace;
  font-size: 13px;
  background-color: var(--color-bg);
  color: var(--color-text);
  border: 1px solid var(--color-border);
  box-sizing: border-box;
}

.add-friend-form button {
  white-space: nowrap;
  padding: 6px 10px;
  font-family: monospace;
  font-size: 12px;
}

.friends-error {
  margin-top: 10px;
  padding: 8px 10px;
  border: 1px solid red;
  color: red;
  font-size: 12px;
  word-break: break-word;
}

.friends-loading,
.friends-empty {
  text-align: center;
  padding: 18px 10px;
  opacity: 0.75;
  font-size: 12px;
}

.friends-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 14px;
  max-height: 55vh;
  overflow-y: auto;
}

.friend-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid var(--color-border);
  cursor: pointer;
}

.friend-row:hover {
  background-color: rgba(170, 170, 170, 0.15);
}

.friend-row.active {
  border-color: #2196f3;
}

.friend-info {
  min-width: 0;
  flex: 1;
}

.friend-name {
  font-weight: bold;
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.friend-sub {
  font-size: 11px;
  opacity: 0.7;
  margin-top: 2px;
  word-break: break-all;
}

.badge {
  font-size: 10px;
  font-weight: normal;
  padding: 1px 5px;
  border: 1px solid var(--color-border);
}

.active-badge {
  border-color: #2196f3;
  color: #2196f3;
}

.danger-btn:hover {
  border-color: red;
  color: red;
}

.friends-footer-note {
  margin-top: 12px;
  font-size: 11px;
  opacity: 0.7;
}
</style>
