// http.ts —— Axios 封装：请求拦截注入 Token、响应拦截统一解包与异常处理

import axios, { type AxiosRequestConfig } from 'axios'
import { STORAGE_KEY, STORAGE_USER_KEY } from '@/config'

export interface ApiResponse<T = unknown> {
  code: number
  message?: string
  data?: T
}

const instance = axios.create({
  baseURL: import.meta.env.VITE_API_BASE || 'http://127.0.0.1:3001/api',
  timeout: 8000,
})

// 请求拦截：附加登录令牌
instance.interceptors.request.use((config) => {
  const token = localStorage.getItem(STORAGE_KEY) || sessionStorage.getItem(STORAGE_KEY)
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

// 响应拦截：统一返回业务数据；401 清理登录态并跳转登录页
instance.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status
    const url: string = error.config?.url || ''
    const message: string = error.response?.data?.message || (error.code === 'ECONNABORTED' ? '请求超时' : '网络异常，无法连接仿真平台')
    if (status === 401 && !url.includes('/auth/login')) {
      localStorage.removeItem(STORAGE_KEY)
      localStorage.removeItem(STORAGE_USER_KEY)
      if (!window.location.hash.startsWith('#/login')) window.location.hash = '#/login'
    }
    return Promise.reject(Object.assign(new Error(message), { status }))
  },
)

/** 通用请求方法：成功返回 data 字段，失败抛出带 message 的 Error */
export async function request<T>(config: AxiosRequestConfig): Promise<T> {
  const res = await instance.request<ApiResponse<T>>(config)
  const body = res.data
  if (body.code !== 0) throw new Error(body.message || '请求失败')
  return body.data as T
}

export default instance
