<!-- UsersView.vue —— 用户管理页（仅管理员）：用户列表与新增用户 -->
<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { ElMessage, type FormInstance, type FormRules } from 'element-plus'
import { Plus, Refresh } from '@element-plus/icons-vue'
import { userApi } from '@/api'
import { ROLE_DESC, ROLE_LABEL } from '@/config'
import type { Role, User } from '@/types'

const users = ref<User[]>([])
const loading = ref(false)
const dialogVisible = ref(false)
const submitting = ref(false)
const formRef = ref<FormInstance>()
const form = reactive({ username: '', name: '', role: 'viewer' as Role, password: '' })

const rules: FormRules = {
  username: [
    { required: true, message: '请输入用户名', trigger: 'blur' },
    { pattern: /^[a-zA-Z0-9_]{3,16}$/, message: '3-16 位字母、数字或下划线', trigger: 'blur' },
  ],
  name: [{ required: true, message: '请输入显示名称', trigger: 'blur' }],
  password: [
    { required: true, message: '请输入初始密码', trigger: 'blur' },
    { min: 6, message: '密码至少 6 位', trigger: 'blur' },
  ],
}

async function load() {
  loading.value = true
  try {
    users.value = await userApi.list()
  } catch (e) {
    ElMessage.error((e as Error).message)
  } finally {
    loading.value = false
  }
}

function openDialog() {
  form.username = ''
  form.name = ''
  form.role = 'viewer'
  form.password = ''
  dialogVisible.value = true
}

async function submit() {
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid) return
  submitting.value = true
  try {
    await userApi.create({ ...form })
    ElMessage.success(`用户 ${form.username} 已创建（密码经 SHA-256 加盐摘要后存储）`)
    dialogVisible.value = false
    await load()
  } catch (e) {
    ElMessage.error((e as Error).message)
  } finally {
    submitting.value = false
  }
}

onMounted(load)
</script>

<template>
  <div class="page">
    <section class="panel">
      <div class="panel-head">
        <h3 class="panel-title">用户与角色权限</h3>
        <div class="panel-extra">
          <el-button size="small" :icon="Refresh" :loading="loading" @click="load">刷新</el-button>
          <el-button size="small" type="primary" :icon="Plus" data-testid="btn-add-user" @click="openDialog">新增用户</el-button>
        </div>
      </div>
      <div class="panel-body">
        <div class="role-cards">
          <div v-for="(desc, role) in ROLE_DESC" :key="role" class="role-card">
            <b>{{ ROLE_LABEL[role as Role] }}</b>
            <span class="muted">{{ desc }}</span>
          </div>
        </div>

        <el-table :data="users" size="default" empty-text="暂无用户">
          <el-table-column label="用户名" prop="username" width="160">
            <template #default="{ row }"><span class="mono">{{ row.username }}</span></template>
          </el-table-column>
          <el-table-column label="显示名称" prop="name" width="160" />
          <el-table-column label="角色" width="110">
            <template #default="{ row }">
              <el-tag :type="row.role === 'admin' ? 'danger' : row.role === 'operator' ? 'warning' : 'info'" size="small">{{ ROLE_LABEL[row.role as Role] }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="权限说明" min-width="260">
            <template #default="{ row }">{{ ROLE_DESC[row.role as Role] }}</template>
          </el-table-column>
          <el-table-column label="状态" width="90">
            <template #default="{ row }">
              <span class="tag" :class="row.enabled !== false ? 'is-good' : 'is-muted'">{{ row.enabled !== false ? '启用' : '禁用' }}</span>
            </template>
          </el-table-column>
          <el-table-column label="密码存储" width="120">
            <template #default><span class="muted">SHA-256 摘要</span></template>
          </el-table-column>
        </el-table>
      </div>
    </section>

    <el-dialog v-model="dialogVisible" title="新增用户" width="440px">
      <el-form ref="formRef" :model="form" :rules="rules" label-width="84px">
        <el-form-item label="用户名" prop="username">
          <el-input v-model="form.username" placeholder="3-16 位字母数字下划线" />
        </el-form-item>
        <el-form-item label="显示名称" prop="name">
          <el-input v-model="form.name" placeholder="例如：张三" />
        </el-form-item>
        <el-form-item label="角色" prop="role">
          <el-radio-group v-model="form.role">
            <el-radio value="admin">管理员</el-radio>
            <el-radio value="operator">操作员</el-radio>
            <el-radio value="viewer">查看员</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="初始密码" prop="password">
          <el-input v-model="form.password" type="password" show-password placeholder="至少 6 位" />
        </el-form-item>
        <p class="dialog-tip muted">密码仅以加盐 SHA-256 摘要形式保存在仿真平台，不存储明文。</p>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" data-testid="btn-submit-user" @click="submit">创建用户</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped lang="scss">
.role-cards {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  margin-bottom: 14px;
}

.role-card {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 12px;
  border-radius: 8px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  font-size: 12px;

  b {
    font-size: 14px;
    color: #8fbcff;
  }
}

.dialog-tip {
  font-size: 12px;
  margin: 0 0 0 84px;
}

@media (max-width: 760px) {
  .role-cards {
    grid-template-columns: 1fr;
  }
}
</style>
