import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useApi, Page, ErrorBox, Badge } from '../components/ui'
import { LineChart } from '../components/LineChart'
import { useSession } from '../session'
import { won } from '../format'

const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10)
type GK = 'bean' | 'milk' | 'syrup' | 'powder' | 'bakery'
const G: { key: GK; name: string; unit: string; sales: string }[] = [
  { key: 'bean', name: '원두', unit: 'kg', sales: '음료 매출' },
  { key: 'milk', name: '우유', unit: 'L', sales: '음료 매출' },
  { key: 'syrup', name: '시럽', unit: 'L', sales: '음료 매출' },
  { key: 'powder', name: '파우더', unit: 'kg', sales: '음료 매출' },
  { key: 'bakery', name: '베이커리', unit: 'kg', sales: '디저트 매출' },
]
const BASIS = { receipt: { name: '물류 입고 기준', qty: '입고량', cost: '물류 금액', ratio: '물류 비율' }, usage: { name: '재고 소진 기준', qty: '소진량', cost: '소진 원가', ratio: '원가 비율' } }

// 표현: 추정 지표라 대략값으로 ("약 23.7만원", "약 9%")
const approxWon = (v: number | null | undefined) => v == null ? '—' : v >= 10000 ? `약 ${(v / 10000).toLocaleString('ko-KR', { maximumFractionDigits: 1 })}만원` : `약 ${won(Math.round(v / 100) * 100)}원`
const approxPct = (v: number | null | undefined) => v == null ? '—' : `약 ${v < 10 ? v.toFixed(1).replace(/\.0$/, '') : Math.round(v)}%`
const qtyFmt = (v: number | null | undefined, unit: string) => v == null ? '—' : `${v.toLocaleString('ko-KR', { maximumFractionDigits: 1 })}${unit}`
const avg = (xs: (number | null | undefined)[]) => { const v = xs.filter((x): x is number => x != null && x > 0); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null }
/** 평소(또는 평균) 대비: ±3% 안이면 "비슷", 아니면 "n% 높음/낮음" */
function relText(v: number | null | undefined, base: number | null, what = '평소') {
  if (v == null || base == null) return <span className="muted">비교할 값 없음</span>
  const d = Math.round((v / base - 1) * 100)
  if (Math.abs(d) < 3) return <span>{what}와 비슷</span>
  return <span>{what}보다 <span style={{ fontWeight: 600 }}>{Math.abs(d)}% {d > 0 ? '높음' : '낮음'}</span></span>
}

type U = 'month' | 'week'
const PER: Record<U, string> = { month: '달', week: '주' }
const label = (u: U, b: string) => u === 'month' ? `${b.slice(2, 4)}.${b.slice(5, 7)}` : `${b.slice(5, 7)}/${b.slice(8)}`
/** 이동 평균 (주별 입고는 입고 주기 따라 들쭉날쭉 → 4주 평균을 같이 봄) */
const moving = (xs: (number | null)[], n: number) => xs.map((_, i) => { if (i < n - 1) return null; const w = xs.slice(i - n + 1, i + 1); return w.some(v => v == null) ? null : Math.round((w as number[]).reduce((a, b) => a + b, 0) / n) })

/** 한 단위(월별·주별)의 행·평소 수준 */
function view(x: any, store: string) {
  const rows: any[] = x ? (store ? x.stores[0]?.rows ?? [] : x.total) : []
  const done = rows.filter(r => !r.in_progress)
  const last = [...done].reverse().find(r => G.some(g => r[g.key].qty > 0))
  const base = Object.fromEntries(G.map(g => [g.key, avg(done.map(r => r[g.key].per_unit))])) as Record<GK, number | null>
  return { rows, done, last, base }
}

/** 재고 소비 분석 (추정 지표): 판매 금액 ÷ 물류(입고)량 · 물류 비율 · 손실 비중. 월별·주별로 나눠 보고, 절대값이 아니라 평소 수준·매장 간 비교로 해석 */
export function Consumption() {
  const s = useSession()
  const [tu, setTu] = useState<U>('month')
  const [basis, setBasis] = useState<'receipt' | 'usage'>('receipt')
  const [tg, setTg] = useState<GK>('bean')
  const [to, setTo] = useState(today())
  const store = s.storeId !== 'ALL' && (s.currentStore?.site_type ?? 'STORE') === 'STORE' ? s.storeId : ''
  const q = (u: U) => `/api/core/reports/consumption?unit=${u}&basis=${basis}&to=${to}&count=${u === 'month' ? 12 : 16}${store ? `&storeId=${store}` : ''}`
  const dm = useApi<any>(q('month'), [basis, to, store])
  const dw = useApi<any>(q('week'), [basis, to, store])
  const V: Record<U, ReturnType<typeof view>> = { month: view(dm.data, store), week: view(dw.data, store) }
  const X: Record<U, any> = { month: dm.data, week: dw.data }
  const B = BASIS[basis]
  const name = store ? s.currentStore?.name : '볼 수 있는 매장 합산'
  const gsel = G.find(g => g.key === tg)!
  const tv = V[tu]
  const idx = (u: U, g: GK) => V[u].done.map(r => r[g].per_unit == null || V[u].base[g] == null ? null : Math.round(r[g].per_unit / V[u].base[g]! * 100))
  const wIdx = idx('week', tg)
  const missing: any[] = dm.data?.missing_weight ?? []
  return (
    <Page title="재고 소비" sub={`${name} · 판매 금액과 ${basis === 'receipt' ? '물류(입고)' : '재고 소진'}량으로 본 추정 지표 · 월별·주별 · 금액은 공급가(VAT 제외)`}
      actions={<>
        <div className="seg" role="group" aria-label="기준"><button className={basis === 'receipt' ? 'on' : ''} onClick={() => setBasis('receipt')}>물류 입고 기준</button><button className={basis === 'usage' ? 'on' : ''} onClick={() => setBasis('usage')}>재고 소진 기준</button></div>
        <input id="cs-to" type="date" aria-label="마지막 기간 기준일" value={to} onChange={e => setTo(e.target.value)} />
      </>}>
      <ErrorBox error={dm.error ?? dw.error} />
      <div className="note info">이 화면의 값은 <b>판단을 돕는 추정치</b>입니다. <b>월별</b>은 입고 시점의 영향이 적어 흐름을 보기에 좋고, <b>주별</b>은 변화를 빨리 볼 수 있지만 입고 주기에 따라 들쭉날쭉하므로 <b>4주 평균</b>과 함께 보세요. 한 기간의 숫자보다 <b>평소 수준과의 차이</b>와 <b>다른 매장과의 차이</b>를 보세요. 음료 매출은 원두·우유·시럽·파우더, 디저트 매출은 베이커리 총중량과 비교합니다. 1단위당 매출이 평소보다 <b>낮으면</b> 같은 매출에 재료가 더 들어간 것(과사용·폐기·기록 누락 또는 미리 입고)으로, <b>높으면</b> 재료가 덜 들어온 것(재고 소진·입고 지연)으로 볼 수 있습니다.</div>
      {s.storeId !== 'ALL' && !store && <div className="note warn">본사·베이커리는 매출이 없어 전체 매장 합산을 보여 줍니다.</div>}
      {dm.data && dw.data && <>
        <div className="grid5">
          {G.map(g => <div key={g.key} className="card stat">
            <small>{g.name} 1{g.unit}당 {g.sales}</small>
            {(['month', 'week'] as U[]).map(u => { const l = V[u].last; const v = l?.[g.key]; return <div key={u} className="cs-line">
              <span className="muted small">{u === 'month' ? '월' : '주'} {l ? label(u, l.bucket) : ''}</span>
              <b className="tnum">{approxWon(v?.per_unit)}</b>
              <span className="small">{relText(v?.per_unit, V[u].base[g.key])}</span>
            </div> })}
            <span className="muted small">{B.ratio} {approxPct(V.month.last?.[g.key].cost_ratio)} · 손실 {approxPct(V.month.last?.[g.key].loss_ratio)} (월)</span>
          </div>)}
        </div>
        {missing.length > 0 && <div className="note warn">
          단위당 중량·용량이 없는 품목 {missing.length}개는 양 계산에서 빠졌습니다(금액 비율에는 포함): {missing.slice(0, 5).map((m: any) => `${m.name}(${m.unit})`).join(', ')}{missing.length > 5 ? ' 외' : ''}.
          {s.has('HQ_ADMIN', 'LOGISTICS_MGR') ? <> <Link to="/admin/catalog">품목·단가</Link>에서 [수정] › 단위당 중량·용량을 넣으세요.</> : ' 물류 관리자에게 입력을 요청하세요.'}
        </div>}
        <div className="seg" role="tablist" aria-label="그룹" style={{ marginTop: 8 }}>
          {G.map(g => <button key={g.key} role="tab" aria-selected={tg === g.key} className={tg === g.key ? 'on' : ''} onClick={() => setTg(g.key)}>{g.name}</button>)}
        </div>
        <h2 className="section-title">{gsel.name} · 평소 대비 흐름 <small className="muted">{gsel.sales} ÷ {gsel.name} {B.qty} · 평균 = 100, 진행 중인 기간 제외</small></h2>
        <div className="grid2">
          <section className="card">
            <h3>월별 <small className="muted">최근 {V.month.done.length}개월</small></h3>
            <LineChart title={`${gsel.name} 1${gsel.unit}당 ${gsel.sales}, 월별 평균 대비 지수`} height={200} labels={V.month.done.map(r => label('month', r.bucket))} fmt={v => `${v} (평균 100)`} axisFmt={v => `${v}`}
              series={[{ key: 'm', name: '월별', color: 'var(--series-1)', values: idx('month', tg) }]} />
          </section>
          <section className="card">
            <h3>주별 <small className="muted">최근 {V.week.done.length}주 · 점선 = 4주 평균</small></h3>
            <LineChart title={`${gsel.name} 1${gsel.unit}당 ${gsel.sales}, 주별 평균 대비 지수와 4주 평균`} height={200} labels={V.week.done.map(r => label('week', r.bucket))} fmt={v => `${v} (평균 100)`} axisFmt={v => `${v}`}
              series={[{ key: 'w', name: '주별', color: 'var(--series-1)', values: wIdx }, { key: 'w4', name: '4주 평균', color: 'var(--series-2)', dash: true, values: moving(wIdx, 4) }]} />
          </section>
        </div>
        <section className="card">
          <h2>{gsel.name} 손실 비중 <small className="muted">{B.qty} 중 손실·결손 (%)</small></h2>
          <div className="grid2">
            {(['month', 'week'] as U[]).map(u => <LineChart key={u} title={`${gsel.name} ${u === 'month' ? '월별' : '주별'} 손실 비중 (%)`} height={170} labels={V[u].done.map(r => label(u, r.bucket))} fmt={v => `약 ${v}%`} axisFmt={v => `${v}%`}
              series={[{ key: u, name: u === 'month' ? '월별' : '주별', color: 'var(--series-1)', values: V[u].done.map(r => r[tg].loss_ratio) }]} />)}
          </div>
        </section>
        <section className="card table-wrap">
          <h2 style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>{gsel.name} · {gsel.sales} <small className="muted">{B.name}</small>
            <span className="seg" role="group" aria-label="표 기간 단위" style={{ marginLeft: 'auto' }}><button className={tu === 'month' ? 'on' : ''} onClick={() => setTu('month')}>월별</button><button className={tu === 'week' ? 'on' : ''} onClick={() => setTu('week')}>주별</button></span></h2>
          <table className="tbl compact">
            <thead><tr><th>{tu === 'month' ? '월' : '주(월요일)'}</th><th className="num">입고량</th><th className="num">소진량</th><th className="num">손실·결손</th>
              <th className="num">{B.cost}</th><th className="num">{gsel.sales}</th><th className="num">1{gsel.unit}당 매출(추정)</th><th>평소 대비</th><th className="num">{B.ratio}</th><th className="num">손실 비중</th></tr></thead>
            <tbody>{[...tv.rows].reverse().map(r => { const v = r[gsel.key]; return <tr key={r.bucket}>
              <td>{tu === 'month' ? r.bucket.slice(0, 7) : r.bucket}{r.in_progress && <> <Badge>진행 중</Badge></>}</td>
              <td className="num">{qtyFmt(v.receipt_qty, gsel.unit)}</td><td className="num">{qtyFmt(v.used_qty, gsel.unit)}</td><td className="num">{qtyFmt(v.loss_qty, gsel.unit)}</td>
              <td className="num">{won(v.cost)}</td><td className="num">{won(v.sales)}</td>
              <td className="num"><b>{approxWon(v.per_unit)}</b></td><td className="small">{r.in_progress ? <span className="muted">집계 중</span> : relText(v.per_unit, tv.base[gsel.key])}</td>
              <td className="num">{approxPct(v.cost_ratio)}</td>
              <td className="num">{v.loss_ratio != null && v.loss_ratio >= 10 ? <Badge tone="warn">{approxPct(v.loss_ratio)}</Badge> : approxPct(v.loss_ratio)}</td></tr> })}</tbody>
          </table>
        </section>
        {!store && X.month.stores.length > 1 && V.month.last && V.week.last && (() => {
          const pick = (u: U) => X[u].stores.map((st: any) => st.rows.find((q: any) => q.bucket === V[u].last.bucket)?.[gsel.key])
          const pm = pick('month'), pw = pick('week')
          const mm = avg(pm.map((v: any) => v?.per_unit)), mw = avg(pw.map((v: any) => v?.per_unit))
          return <section className="card table-wrap">
            <h2>매장 비교 · {gsel.name} <small className="muted">매장 평균과의 차이 · 월 {label('month', V.month.last.bucket)} / 주 {label('week', V.week.last.bucket)}</small></h2>
            <table className="tbl compact">
              <thead><tr><th>매장</th><th className="num">월 1{gsel.unit}당 {gsel.sales}</th><th>월 · 매장 평균 대비</th><th className="num">주 1{gsel.unit}당 {gsel.sales}</th><th>주 · 매장 평균 대비</th><th className="num">{B.ratio} (월)</th><th className="num">손실 비중 (월)</th></tr></thead>
              <tbody>{X.month.stores.map((st: any, i: number) => { const v = pm[i], w = pw[i]; return <tr key={st.id}>
                <td>{st.name}</td>
                <td className="num">{approxWon(v?.per_unit)}</td><td className="small">{v?.per_unit == null ? <span className="muted">자료 없음</span> : relText(v.per_unit, mm, '평균')}</td>
                <td className="num">{approxWon(w?.per_unit)}</td><td className="small">{w?.per_unit == null ? <span className="muted">자료 없음</span> : relText(w.per_unit, mw, '평균')}</td>
                <td className="num">{approxPct(v?.cost_ratio)}</td><td className="num">{approxPct(v?.loss_ratio)}</td></tr> })}</tbody>
            </table>
          </section>
        })()}
        <p className="muted small">
          <b>{B.name}</b>: {basis === 'receipt'
            ? '그 기간에 물류·구매로 들어온 양과 금액을 씁니다. 실사가 없어도 계산되지만, 몰아서 입고하면 그 기간이 낮게·다음 기간이 높게 보입니다(주별에서 더 크게).'
            : '실사의 판매 소진·차이, 손실·결손, 내부사용으로 빠진 양과 원가를 씁니다. 실제 사용에 가깝지만 실사를 해야 잡힙니다.'}
          {' '}그룹: 원두 = 커피(원두), 우유 = 유제품(L), 시럽 = 시럽·소스(L), 파우더 = 파우더(kg), 베이커리 = 디저트·베이킹 재료(kg). 품목의 단위당 중량·용량으로 kg·L로 바꿉니다.
          판매 제품별 수량(POS)이 연동되면 레시피 기준 수율로 더 정확하게 볼 수 있습니다. 데모의 과거 이력은 가상값입니다.
        </p>
      </>}
    </Page>
  )
}
