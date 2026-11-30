import { csv } from './csv.js'
import { ApiError } from './errors.js'
import * as mock from '../mocks/mockApi.js'

const USE_MOCK = import.meta.env.VITE_USE_MOCK === '1'
let onUnauthorized = () => { }
export const setUnauthorizedHandler = (fn) => (onUnauthorized = fn)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// ไฟล์ดาวน์โหลด: คืน blob + ชื่อไฟล์จากเซิร์ฟเวอร์ (ถ้ามี)
async function asFile(res) {
    if (res.headers.get('Content-Type')?.includes('application/json')) {
        const data = await res.json()
        const columns = data.columns ?? ['file', 'row', 'column', 'action', 'source', 'before', 'after']
        const rows = data.rows ?? data.cleansing.map(entry => columns.map(column => entry[column]))
        return { blob: new Blob([csv([columns, ...rows])], { type: 'text/csv;charset=utf-8' }), filename: '' }
    }
    const m = (res.headers.get('Content-Disposition') || '').match(/filename="?([^";]+)"?/)
    return { blob: await res.blob(), filename: m?.[1] || '' }
}

async function send(method, path, body, headers, parse) {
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
    if (res.ok) return parse ? parse(res) : res.status === 204 ? null : res.json()
    const data = await res.json().catch(() => ({}))
    const code = data?.error?.code || (res.status === 413 ? 'PAYLOAD_TOO_LARGE' : res.status === 503 ? 'SERVER_WAKING' : 'UNKNOWN')
    throw new ApiError(code, res.status, { message: data?.error?.message, details: data?.error?.details })
}

// refresh ต้องยิงทีละครั้ง: คำขอที่โดน 401 พร้อมกันใช้ผลรอบเดียวกัน
const NO_REFRESH = ['/auth/refresh', '/auth/login', '/auth/logout', '/auth/config']
let refreshing = null
const refresh = () => (refreshing ||= send('POST', '/auth/refresh').finally(() => { refreshing = null }))

function signedOut() {
    onUnauthorized()
    return new ApiError('UNAUTHENTICATED', 401)
}

async function real(method, path, body, headers, parse) {
    let refreshed = false
    for (let i = 0; ; ) {
        try {
            return await send(method, path, body, headers, parse)
        } catch (e) {
            if (e.status === 503 && i < 3) { i++; await sleep(3000); continue }
            if (e.status !== 401 || NO_REFRESH.includes(path.split('?')[0])) throw e
            if (refreshed) throw signedOut()
            try {
                await refresh()
            } catch (err) {
                // เน็ตหลุดหรือเซิร์ฟเวอร์ล่ม ไม่ใช่เรื่องสิทธิ์ จึงไม่เตะออกจากระบบ
                if (err.status === 401 || err.status === 403) throw signedOut()
                throw err
            }
            refreshed = true
        }
    }
}

const call = USE_MOCK ? mock.handle : real

export const api = {
    delete: (path) => call('DELETE', path),
    get: (path) => call('GET', path),
    post: (path, body, headers) => call('POST', path, body, headers),
    put: (path, body) => call('PUT', path, body),
    download: (path) => (USE_MOCK ? mock.download(path) : real('GET', path, undefined, undefined, asFile)),
}
