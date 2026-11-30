import { ApiError } from './errors.js'
import * as mock from '../mocks/mockApi.js'

const USE_MOCK = import.meta.env.VITE_USE_MOCK === '1'
let onUnauthorized = () => { }
export const setUnauthorizedHandler = (fn) => (onUnauthorized = fn)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function send(method, path, body, headers) {
    let res
    try {
        res = await fetch('/api' + path, {
            method,
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json', ...headers },
            body: body === undefined ? undefined : JSON.stringify(body),
        })
    } catch {
        throw new ApiError('NETWORK')
    }
    if (res.ok) return res.status === 204 ? null : res.json()
    const data = await res.json().catch(() => ({}))
    const code = data?.error?.code || (res.status === 413 ? 'PAYLOAD_TOO_LARGE' : res.status === 503 ? 'SERVER_WAKING' : 'UNKNOWN')
    throw new ApiError(code, res.status, { message: data?.error?.message, details: data?.error?.details })
}

const NO_REFRESH = (p) =>
    p === '/auth/refresh' || p === '/auth/logout' || p === '/auth/config' || p.startsWith('/auth/login')

// ยิง refresh ได้ทีละครั้ง: คำขอที่ได้ 401 พร้อมกันจะรอ promise ตัวเดียวกัน
let refreshing = null
function refreshSession() {
    refreshing ||= send('POST', '/auth/refresh').finally(() => { refreshing = null })
    return refreshing
}

async function withWakeRetry(fn) {
    for (let i = 0; ; i++) {
        try {
            return await fn()
        } catch (e) {
            if (e.status === 503 && i < 3) { await sleep(3000); continue }
            throw e
        }
    }
}

async function real(method, path, body, headers) {
    const run = () => withWakeRetry(() => send(method, path, body, headers))
    try {
        return await run()
    } catch (e) {
        if (e.status !== 401 || NO_REFRESH(path)) throw e
        try {
            await refreshSession()
        } catch (r) {
            // เด้งออกเฉพาะเมื่อ session หมดจริง · เน็ตหลุด/เซิร์ฟเวอร์ล่มไม่ใช่เหตุให้ออกจากระบบ
            if (r.status === 401 || r.status === 403) {
                onUnauthorized()
                throw new ApiError('UNAUTHENTICATED', 401)
            }
            throw r
        }
        try {
            return await run()
        } catch (e2) {
            if (e2.status === 401) onUnauthorized()
            throw e2
        }
    }
}

const call = USE_MOCK ? mock.handle : real

export const api = {
    get: (path) => call('GET', path),
    post: (path, body, headers) => call('POST', path, body, headers),
    put: (path, body) => call('PUT', path, body),
}