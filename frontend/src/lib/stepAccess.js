import { useDatasetStore } from '../stores/dataset.js'
import { useJobStore } from '../stores/job.js'

// กติกาว่าแต่ละขั้นเปิดได้เมื่อไร ใช้ร่วมกันทั้ง router และเมนู
export function useStepAccess() {
  const ds = useDatasetStore()
  const job = useJobStore()
  const scheduleId = () => (ds.validated && job.job?.status === 'succeeded' ? job.job.scheduleId : null)

  function blocked(path, query = {}) {
    const needUpload = { to: '/upload', reason: 'อัปโหลดไฟล์ให้ครบ 7 ประเภทก่อน' }
    if (path === '/validate') return ds.ready ? null : needUpload
    if (path === '/generate') {
      if (!ds.ready) return needUpload
      if (ds.state === 'passed' || query.job || query.jobId) return null
      return { to: '/validate', reason: 'ตรวจสอบข้อมูลให้ผ่านก่อน' }
    }
    if (path === '/timetable' || path === '/export') {
      if (!ds.ready) return needUpload
      if (query.schedule || scheduleId()) return null
      return { to: '/generate', reason: 'จัดตารางให้สำเร็จก่อน' }
    }
    return null
  }

  return { blocked, scheduleId }
}