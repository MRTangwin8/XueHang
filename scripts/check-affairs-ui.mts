import assert from 'node:assert/strict'
import { reviewedAlert } from '../web/src/modules/parttime/review.ts'
import { filingDate } from '../web/src/modules/registrar/filingDate.ts'

const old = { id: 3, status: 'OPEN', minutes: 1800, updatedAt: 'a' }
const changed = { ...old, minutes: 1920, updatedAt: 'b' }
const closed = { ...old, status: 'CLOSED', updatedAt: 'c' }
assert.equal(reviewedAlert(old, [{ ...old, id: 4 }, changed]), changed)
assert.equal(reviewedAlert(old, [closed]), closed)
assert.equal(reviewedAlert(old, [{ ...changed, id: 4 }]), undefined)

const at = new Date('2026-12-26T15:30Z')
const filing = (timezone: string, dueOn = '2026-12-27') => filingDate({ student: { campus: { timezone } }, dueOn }, at)
assert.deepEqual(filing('Asia/Tokyo'), { today: '2026-12-27', days: 0 })
assert.deepEqual(filing('Asia/Shanghai'), { today: '2026-12-26', days: 1 })
assert.equal(filing('Asia/Tokyo', '2026-12-26').days, -1)
console.log('PASS alert refresh and campus filing dates')
