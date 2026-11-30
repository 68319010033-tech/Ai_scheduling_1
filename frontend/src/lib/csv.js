export const csv = (rows) => '\uFEFF' + rows.map((r) => r.map((v) => {
    const s = String(v ?? '')
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
}).join(',')).join('\r\n') + '\r\n'
