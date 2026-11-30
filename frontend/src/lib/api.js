import { ApiError } from './errors.js'
import * as mock from '../mocks/mockApi.js'

const USE_MOCK = import.meta.env.VITE_USE_MOCK === '1'
let onUnauthorized = () => { }
export const setUnauthorizedHandler = (fn) => (onUnauthorized = fn)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// ไฟล์ดาวน์โหลด: คืน blob + ชื่อไฟล์จากเซิร์ฟเวอร์ (ถ้ามี)
async function asFile(res) {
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

async function real(method, path, body, headers, parse) {
    for (let i = 0; ; i++) {
        try {
            return await send(method, path, body, headers, parse)
        } catch (e) {
            if (e.status === 503 && i < 3) { await sleep(3000); continue }
            if (e.status === 401 && path !== '/auth/refresh' && !path.startsWith('/auth/login')) {
                try {
                    await send('POST', '/auth/refresh')
                    return await send(method, path, body, headers, parse)
                } catch {
                    onUnauthorized()
                    throw new ApiError('UNAUTHORIZED', 401)
                }
            }
            throw e
        }
    }
}

const call = USE_MOCK ? mock.handle : real

export const api = {
    get: (path) => call('GET', path),
    post: (path, body, headers) => call('POST', path, body, headers),
    put: (path, body) => call('PUT', path, body),
    download: (path) => (USE_MOCK ? mock.download(path) : real('GET', path, undefined, undefined, asFile)),
}