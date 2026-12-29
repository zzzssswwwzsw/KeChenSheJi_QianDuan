<!-- LoginView.vue —— 登录页：账号密码登录、记住登录状态、演示账号快速填充 -->
<script setup lang="ts">
import { reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, type FormInstance, type FormRules } from 'element-plus'
import { User, Lock } from '@element-plus/icons-vue'
import { useUserStore } from '@/pinia/user'
import { ROLE_DESC, ROLE_LABEL } from '@/config'
import type { Role } from '@/types'

const router = useRouter()
const route = useRoute()
const userStore = useUserStore()

const formRef = ref<FormInstance>()
const loading = ref(false)
const form = reactive({ username: '', password: '', remember: true })

const rules: FormRules = {
  username: [{ required: true, message: '请输入用户名', trigger: 'blur' }],
  password: [{ required: true, message: '请输入密码', trigger: 'blur' }],
}

const demoAccounts: Array<{ username: string; password: string; role: Role }> = [
  { username: 'admin', password: 'admin123', role: 'admin' },
  { username: 'operator', password: 'operator123', role: 'operator' },
  { username: 'viewer', password: 'viewer123', role: 'viewer' },
]

function fillDemo(acc: (typeof demoAccounts)[number]) {
  form.username = acc.username
  form.password = acc.password
}

async function handleLogin() {
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid) return
  loading.value = true
  try {
    const user = await userStore.login(form.username.trim(), form.password, form.remember)
    ElMessage.success(`欢迎回来，${user.name}`)
    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '/monitor'
    router.replace(redirect)
  } catch (e) {
    ElMessage.error((e as Error).message || '登录失败')
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="login-page">
    <section class="brand">
      <div class="brand-mark">
        <span class="dot" />
        UGV CONTROL
      </div>
      <h1>无人车实时监控<br />与任务控制系统</h1>
      <p class="lead">面向低速无人车的实时状态监控、感知数据可视化、手动控制与 AI 任务调度平台。当前接入本地仿真平台，数据刷新周期 200ms。</p>

      <ul class="role-list">
        <li v-for="(desc, role) in ROLE_DESC" :key="role">
          <span class="role-name">{{ ROLE_LABEL[role as Role] }}</span>
          <span class="role-desc">{{ desc }}</span>
        </li>
      </ul>

      <div class="brand-foot">Vue 3 · TypeScript · Vite · Pinia · ECharts · Leaflet · WebSocket</div>
    </section>

    <section class="login-card">
      <h2>账号登录</h2>
      <p class="muted sub">请使用分配的角色账号登录系统</p>

      <el-form ref="formRef" :model="form" :rules="rules" label-position="top" size="large" @keyup.enter="handleLogin">
        <el-form-item label="用户名" prop="username">
          <el-input v-model="form.username" placeholder="请输入用户名" :prefix-icon="User" autocomplete="username" />
        </el-form-item>
        <el-form-item label="密码" prop="password">
          <el-input v-model="form.password" type="password" placeholder="请输入密码" :prefix-icon="Lock" show-password autocomplete="current-password" />
        </el-form-item>
        <div class="row">
          <el-checkbox v-model="form.remember">记住登录状态</el-checkbox>
          <span class="muted tip">密码经 SHA-256 摘要校验，本地不保存明文</span>
        </div>
        <el-button type="primary" class="submit" :loading="loading" @click="handleLogin">{{ loading ? '登录中…' : '登录系统' }}</el-button>
      </el-form>

      <div class="demo">
        <span class="muted">演示账号</span>
        <el-button v-for="acc in demoAccounts" :key="acc.username" size="small" plain @click="fillDemo(acc)">
          {{ ROLE_LABEL[acc.role] }} {{ acc.username }}
        </el-button>
      </div>
    </section>
  </div>
</template>

<style scoped lang="scss">
.login-page {
  min-height: 100%;
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(360px, 0.85fr);
  background:
    radial-gradient(900px 520px at 12% 8%, rgba(57, 135, 229, 0.12), transparent 60%),
    var(--bg);
}

.brand {
  padding: 72px 64px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 24px;
  border-right: 1px solid var(--border);
}

.brand-mark {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  letter-spacing: 0.14em;
  color: var(--text-2);
  font-weight: 600;

  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--accent);
    box-shadow: 0 0 0 4px rgba(57, 135, 229, 0.2);
  }
}

h1 {
  font-size: clamp(30px, 3.6vw, 46px);
  line-height: 1.2;
  font-weight: 700;
  letter-spacing: -0.01em;
}

.lead {
  max-width: 46ch;
  color: var(--text-2);
  font-size: 15px;
  line-height: 1.75;
}

.role-list {
  list-style: none;
  margin: 8px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-width: 520px;

  li {
    display: grid;
    grid-template-columns: 72px 1fr;
    gap: 12px;
    align-items: baseline;
    padding: 10px 14px;
    background: rgba(255, 255, 255, 0.03);
    border: 1px solid var(--border);
    border-radius: 8px;
  }
}

.role-name {
  color: var(--accent);
  font-weight: 600;
}

.role-desc {
  color: var(--text-2);
  font-size: 13px;
}

.brand-foot {
  margin-top: 12px;
  font-size: 12px;
  color: var(--muted);
}

.login-card {
  align-self: center;
  justify-self: center;
  width: min(400px, calc(100% - 40px));
  padding: 32px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 14px;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.45);

  h2 {
    font-size: 22px;
    font-weight: 600;
  }

  .sub {
    margin: 6px 0 22px;
    font-size: 13px;
  }
}

.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 18px;
  flex-wrap: wrap;
}

.tip {
  font-size: 12px;
}

.submit {
  width: 100%;
  height: 42px;
  font-weight: 600;
}

.demo {
  margin-top: 22px;
  padding-top: 16px;
  border-top: 1px dashed var(--border);
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 12px;

  .el-button + .el-button {
    margin-left: 0;
  }
}

@media (max-width: 900px) {
  .login-page {
    grid-template-columns: 1fr;
  }
  .brand {
    padding: 40px 24px 8px;
    border-right: none;
    gap: 16px;
  }
  .role-list,
  .brand-foot {
    display: none;
  }
  .login-card {
    margin: 16px auto 40px;
  }
}
</style>
