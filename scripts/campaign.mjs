import { openBrowser, useCompactAssets } from './browser.mjs'
import { actTwo, actThree, actFour, actFive, installMissionInput } from './mission-input.mjs'
import { campaignScore } from '../src/scoring.ts'
import { mkdir, readFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
const branches = process.argv.includes('--branches')
const verification = process.argv.includes('--verify')
  ? await (await import('./verified-campaign.mjs')).disposableCampaign() : undefined
const [name = branches ? 'branches' : 'campaign', serverPort = '3000', width = '896', fpsArg = '15'] =
  process.argv.slice(2).filter(arg => !['--branches', '--verify'].includes(arg))
const port = verification?.port ?? serverPort
const out = 'shots/' + name
await mkdir(out, { recursive: true })
const b = await openBrowser()
const ctx = await b.newContext({ viewport: { width: +width, height: Math.round((width * 9) / 16) } })
const p = await ctx.newPage()
const profiling = process.env.PROFILE_CAMPAIGN === '1'
const cdp = profiling && await ctx.newCDPSession(p)
const sys = profiling && await b.newBrowserCDPSession()
const sampleMemory = async (phase) => {
  if (!cdp || !sys) return
  const game = await p.evaluate(() => window.profileGame())
  const heap = await cdp.send('Runtime.getHeapUsage')
  const { processInfo } = await sys.send('SystemInfo.getProcessInfo')
  const processes = await Promise.all(processInfo.filter(i => ['renderer', 'GPU', 'browser'].includes(i.type)).map(async i => {
    const mem = await readFile('/proc/' + i.id + '/smaps_rollup', 'utf8').catch(() => '')
    return { pid: i.id, type: i.type, pssMiB: Math.round(+(mem.match(/^Pss:\s+(\d+)/m)?.[1] ?? 0) / 1024) }
  }))
  let vram
  try {
    vram = execFileSync('nvidia-smi', ['--query-gpu=memory.used', '--format=csv,noheader,nounits'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().split('\n').map(Number)
      .reduce((total, used) => total + used, 0)
  } catch { /* GPU counters are unavailable without the NVIDIA tooling. */ }
  console.log('MEM ' + JSON.stringify({ phase, ...game, ...heap, vram, processes }))
}
await useCompactAssets(p, port)
const actOne = [
  'localhost',
  'whiteboard',
  'thermal',
  'labels',
  'driver',
  'alignment',
  'found',
  'podcast',
  'pitch',
]
const acts = [actOne, actTwo, actThree, actFour, actFive]
const list = acts.flat()
const actEnds = {
  pitch: 'ACT I COMPLETE', incidentreview: 'ACT II COMPLETE',
  notafeature: 'ACT III COMPLETE', seriesaroom: 'ACT IV COMPLETE',
}
let errors = 0
p.on('response', (r) => {
  if (!r.ok() && r.status() != 304) {
    console.log('HTTP error', r.url())
    errors++
  }
})
p.on('console', (m) => {
  if (['log', 'error'].includes(m.type())) console.log(m.text().slice(-600))
  if (m.type() === 'error') errors++
})
p.on('pageerror', (e) => {
  console.log('ERROR', e.message, e.stack)
  errors++
})
p.on('crash', () => console.error('Chrome renderer crashed; try COMPACT_ASSETS=1 on a low-memory runner.'))
const get = () => p.evaluate(() => JSON.parse(localStorage.getItem('return-offer.progress.v1')))
const shot = async (key) => p.screenshot({ path: out + '/' + key + '.jpg', type: 'jpeg', quality: 94 })
const load = async () =>
  p.waitForFunction(
    () => !document.querySelector('#intro') || document.querySelector('#intro').classList.contains('ready'),
    undefined,
    { timeout: 60000, polling: 125 },
  )
const tick = async (n = 1) => p.evaluate((n) => window.step(n), n)
const press = async (key) => {
  await p.keyboard.press(key)
  return tick(2)
}
const openCareer = async () => {
  await press('j')
  await p.locator('#tracker').waitFor()
  await p.locator('[data-page="career"]').click()
}
// The finish screen must outlast the 4.4 s result card, then leave only when asked.
const checkFinish = async (name, ending, link) => {
  const finish = p.locator('#finish')
  await tick(6 * +fpsArg)
  const text = await finish.innerText()
  const { runs } = await get()
  const totals = campaignScore(Object.values(runs))
  for (const part of [ending, totals.score.toLocaleString('en-US'), 'Active time', 'Errors', 'Earned']) {
    assert.ok(text.toLowerCase().includes(part.toLowerCase()), 'Finish screen is missing ' + part + ': ' + text)
  }
  assert.equal(await finish.locator('dd').nth(1).textContent(), String(totals.errors))
  const scoreLink = finish.locator('.finish-results a')
  if (link) assert.equal(await scoreLink.getAttribute('href'), link)
  else assert.equal(await scoreLink.count(), 0)
  await shot(name)
  const focused = () => p.evaluate(() => document.activeElement.textContent)
  const first = await focused()
  for (const [left, right] of [['a', 'd'], ['ArrowLeft', 'ArrowRight']]) {
    await press(right)
    assert.notEqual(await focused(), first)
    await press(left)
    assert.equal(await focused(), first)
  }
  if (!link) {
    await finish.getByRole('button', { name: 'Start a verified run' }).click()
    assert.match(await p.locator('#career').innerText(), /Series A\s+·\s+\$8,000,000 raised\s+·\s+20% sold/)
    await p.keyboard.press('Tab')
    assert.ok(await p.evaluate(() => !document.activeElement.closest('#finish')), 'Focus reached the covered finish screen')
    await press('Escape')
    assert.ok(await finish.isVisible())
    await tick()
    assert.equal(await focused(), 'Start a verified run')
  }
  while (await focused() !== 'Roll credits') await press('d')
  await press('e')
  await tick(5 * +fpsArg)
  assert.match(await finish.innerText(), /Nader Dabit/)
  const credit = finish.getByRole('link', { name: 'Built with Devin' })
  assert.equal(await credit.getAttribute('href'), 'https://devin.ai')
  assert.equal(await credit.getAttribute('target'), '_blank')
  assert.ok(await finish.locator('.finish-roll').evaluate(roll => roll.scrollTop > 100))
  await shot(name + '-credits')
  await press('Escape')
  assert.ok(await finish.locator('.finish-title').isVisible())
  await press('Escape')
  assert.ok(await finish.isHidden())
  assert.match(await tick(9 * +fpsArg), ending.includes('Apex') ? /EXITED FOUNDER/ : /SERIES B FOUNDER/)
}
const run = (site, cut = 'ok', frames = []) =>
  p.evaluate(({ site, cut, frames }) => window.run(site, cut, frames), { site, cut, frames })
try {
  await p.exposeFunction('captureFrame', async (name) => {
    await p.screenshot({ path: out + '/' + name + '.png' })
  })
  await p.addInitScript(installMissionInput)
  await p.addInitScript({
    content: `
 window.addEventListener('blur',e=>{if(e.target===window)e.stopImmediatePropagation()},true)
 const queue=new Map()
 let k=0, elapsed=0, labels=[]
 const fps=${+fpsArg}
 // Dialogue waits on Web Audio. Advance its clock with the replay frames,
 // not wall time, while still loading and decoding the real voice clips.
 Object.defineProperty(AudioContext.prototype,'currentTime',{get:()=>elapsed/fps})
 window.requestAnimationFrame=fn=>{queue.set(++k,fn);return k}
 window.cancelAnimationFrame=id=>queue.delete(id)
 const draw=CanvasRenderingContext2D.prototype.fillText
 CanvasRenderingContext2D.prototype.fillText=function(str,...args){
   if(this.canvas.id==='hud')labels.push(str)
   return draw.call(this,str,...args)
 }
 const pause=()=>new Promise(r=>setTimeout(r,5))
 async function ready(){
   const deadline=performance.now()+30000
   while(!document.getElementById('transit').hidden){
     if(performance.now()>deadline)throw Error('transition timeout')
     await pause()
   }
 }
 let nextTick=0
 window.step=async n=>{
   for(let i=0;i<n;i++){
     await ready()
     if(${!!verification}){
       const wait=nextTick-performance.now()
       if(wait>0)await new Promise(r=>setTimeout(r,wait))
       nextTick=Math.max(nextTick,performance.now())+1000/fps
     }
     labels=[]
     const callbacks=Array.from(queue.values());queue.clear()
     for(const fn of callbacks)fn(100+elapsed*1000/fps)
     elapsed++
     if(elapsed%32===0)await pause()
   }
   return labels.join(' ')
 }
 const down=(code,on=true)=>window.dispatchEvent(new KeyboardEvent(on?'keydown':'keyup',{code,key:code,bubbles:true}))
 const up=code=>down(code,false)
 const press=code=>{down(code);up(code)}
 window.run=async(site,cut,frames)=>{
   let action=0,approached=0,verified=0,taken=0
   let skipped=false
   let done=-1
   const guidance=site==='publicbeta'&&cut==='miss' ? {
     prompt:'Pull back to reach cart 01.', goal:'Pull back',
     detail:'0 / 3 landed', feedback:'Short. Pull farther back.'
   } : site==='boardbudget' ? {
     prompt:'Already staffed', goal:'Rush 2/3 · Serve every line',
     detail:'customers waiting', feedback:'Staffed. Follow the gold rings.'
   } : undefined
   let guidanceShots=0
   let bidding, wire
   // Longer standup takes can push Mission 7's post-clear wait past 105s.
   const limit=site==='found'?120:105
   for(let i=0;i<fps*limit;i++){
     const time=i/fps
     if(site==='pitch'&&action>=14&&action<26){
       bidding??=performance.now()-time*1000
       const wait=bidding+time*1000-performance.now()
       if(wait>0)await new Promise(r=>setTimeout(r,wait))
     }
     if(site==='pitch'&&cut==='ok'&&labels.includes('Skip intro')){
       if(skipped)throw Error('Skip remained available after the pitch intro')
       press('KeyE')
       skipped=true
     }else if(done<0){
       const state = await window.playMissionFrame({
         site, cut, i, fps, time, labels, down, up, press,
         action, approached, verified, taken,
       })
       ;({ action, approached, verified, taken } = state)
     }
     const screen=await window.step(1)
     if(site==='pitch' && labels.includes('INVOICE')){
       const parked=labels.slice(0,labels.indexOf('INVOICE')).filter(label=>label==='$30').length
       if(!labels.includes(parked+' / 2 seats') || labels.includes('SOLD')!==(parked===2))
         throw Error('Pitch invoice out of sync with parked bots: '+screen)
     }
     if(site==='pitch' && !wire && screen.includes('% retained')){
       wire=JSON.parse(localStorage.getItem('return-offer.progress.v1'))
       if(!wire?.receipt || wire.assignment || !wire.completed.includes('pitch') || !(wire.best>=wire.raised))
         throw Error('Verified pitch not saved at the wire')
       if(labels.includes('MISSION COMPLETE') || !document.getElementById('fast-travel').hidden)
         throw Error('Pitch completion appeared before closing dialogue finished')
     }
     if(frames.length && frames[0].labels.every(label=>window.hasHudLabel(labels,label))){
       const frame=frames.shift()
       console.log(frame.name+': '+frame.labels.join(' / '))
       await window.captureFrame(frame.name)
     }
     if(cut==='miss'&&labels.includes('Skip intro'))throw Error('Unexpected first-attempt skip: '+site)
     if(guidance&&guidanceShots<2&&window.hasHudLabel(labels,guidance.prompt)&&
         (guidanceShots===0||screen.includes(guidance.feedback))){
       if(!screen.includes(guidance.goal)||!screen.includes(guidance.detail))
         throw Error('missing guidance '+site+' '+screen)
       await window.captureFrame(site+(guidanceShots===0?'-normal':'-rejected'))
       guidanceShots++
     }
     if(site==='returnoffer'&&!document.getElementById('finish').hidden){
       if(cut==='miss')throw Error('unexpected success')
       if(frames.length)throw Error('Missing '+site+' frame: '+frames[0].labels.join(' / '))
       return screen
     }
     if(labels.includes('MISSION FAILED')){
       if(frames.length)throw Error('Failed before '+frames[0].name+': '+labels.join(' '))
       if(guidance&&guidanceShots!==2)throw Error('missing rejection capture '+site)
       if(cut.includes('miss')||cut.includes('late'))return labels.join(' ')
       throw Error('unexpected failure '+site+' '+labels.join(' '))
     }
     if(labels.includes('MISSION COMPLETE')&&done<0){
        if(frames.length)throw Error('Missing '+site+' frame: '+frames[0].labels.join(' / ')+'; got '+labels.join(' '))
        if(guidance&&guidanceShots!==2)throw Error('missing rejection capture '+site)
        done=time
        console.log('finished '+site+' at '+time.toFixed(1)+' '+labels.slice(-2).join(' '))
        if(cut.includes('miss')||cut.includes('late'))throw Error('unexpected success')
        if(site==='pitch'){
          if(cut==='ok'&&!skipped)throw Error('Missing pitch retry skip')
          const saved=JSON.parse(localStorage.getItem('return-offer.progress.v1'))
          if(!wire || wire.receipt!==saved.receipt || wire.raised!==saved.raised || wire.best!==saved.best)
            throw Error('Pitch changed between wire and completion')
        }
        if(site==='boardbudget'&&!window.hasHudLabel(labels,'No notes · 41/41 served'))
          throw Error('Wrong budget outcome: '+labels.join(' '))
        if(site==='incidentreview'){
          if(cut==='jam'&&!taken)throw Error('Missed the live rollback jam')
          const route=cut==='safe'?'Feed stopped':'Live rollback'
          if(!labels.some(label=>label.includes(route)))throw Error('Wrong rollback route: '+labels.join(' '))
        }
        const act = ${JSON.stringify(actEnds)}[site]
        if(act&&!labels.includes(act))throw Error('Missing completion banner: '+act)
        if(site==='pitch'&&cut==='ok'&&!document.getElementById('fast-travel').textContent.includes('Fast travel to Headcount of One'))
          throw Error('Completing the pitch did not offer travel to Mission 10')
        if(site==='incidentreview'&&!document.getElementById('fast-travel').textContent.includes('Fast travel to The Morning After'))
          throw Error('Completing the incident did not offer travel to Mission 14')
        if(site==='notafeature'&&!document.getElementById('fast-travel').textContent.includes('Fast travel to Runway Weather'))
          throw Error('Completing Not a Feature did not offer travel to Mission 18')
        if(site==='seriesaroom'&&!document.getElementById('fast-travel').textContent.includes('Fast travel to Acqui-Hire Rumor'))
          throw Error('Completing Series A Room did not offer travel to Mission 22')
     }
     if(done>=0 && time>done+5.4)return labels.join(' ')
   }
   throw Error('timeout '+site+' '+action+' '+labels.join(' '))
 }`,
  })
  await p.goto('http://localhost:' + port + '/' + (profiling ? '?profile-campaign' : ''))
  await load()
  if ((await tick(3)).includes('Press any key to skip')) await press('e')
  if (branches) await checkBranches()
  else await playCampaign()
  console.log('browser errors', errors)
  assert.equal(errors, 0)
  console.log(branches ? 'Both renewals and both endings passed' : 'Campaign complete: ' + list.length + '/' + list.length + ' story missions')
} finally {
  verification?.close()
  await ctx.close()
  await b.close()
}

async function checkBranches() {
  const resume = async (site, fresh = false) => {
    const completed = list.slice(0, list.indexOf(site))
    if (fresh) {
      await p.evaluate(completed => localStorage.setItem('return-offer.progress.v1',
        JSON.stringify({ completed, discovered: [], company: 'SyncHole' })), completed)
    }
    await p.reload()
    await load()
    assert.ok((await tick(3)).includes((completed.length + 1) + '/25'))
    assert.deepEqual((await get()).completed, completed)
    await press('Enter')
  }
  for (const [days, crews] of [[90, 16], [30, 28]]) {
    await resume('renewal', true)
    await run('renewal', days === 90 ? 'ok' : 'bridge', days === 90 ? [
      { name: 'renewal-before', labels: ['BANK 30 DAYS', 'Risk it for 90 days'] },
      { name: 'renewal-after', labels: ['ON THE LINE · STAY IN THE RING', 'The 30-day offer is gone.'] },
    ] : [{ name: 'renewal-bridge', labels: ['BANK 30 DAYS', 'Bank 30 days'] }])
    assert.deepEqual((await get()).renewal, { days, first: 'dispatch' })
    await press('Enter')
    const result = 'Buyer +$120k · ' + crews + ' crews waiting on shift coverage'
    await run('notafeature', 'buyer-notafeature', [{ name: 'sprint-' + days, labels: [result] }])
    const sprint = { buyer: true, deferred: 'shift', crews }
    assert.deepEqual((await get()).sprint, sprint)
    await resume('runwayweather')
    assert.deepEqual((await get()).sprint, sprint)
    await run('runwayweather', 'buyer', [
      { name: 'plan-' + days, labels: ['Pick how to cover the quarter.', 'Flex cloud · 6 bursts'] },
      { name: 'backlog-' + days, labels: ['Month 1 of 3 · 0/3 walkouts'] },
      { name: 'closing-' + days, labels: ['MISSION COMPLETE'] },
    ])
  }
  await resume('notafeature', true)
  await run('notafeature', 'relay-notafeature')
  assert.deepEqual((await get()).sprint, { buyer: true, deferred: 'dispatch', crews: 8 })
  await press('Enter')
  await run('runwayweather', 'buyer', [
    { name: 'relay-plan', labels: ['Pick how to cover the quarter.', 'Flex cloud · 6 bursts'] },
    { name: 'relay-jam', labels: ['Month 2 of 3 · 0/3 walkouts'] },
  ])
  for (const [outcome, terms, ending, payout] of [
    ['independent', 'team', 'Independent Series B  ·  You $500,000', 'Team: $1,500,000 today'],
    ['acquired', 'founder', 'Apex acquisition  ·  You $3,000,000', 'Team: $7,000,000 in 90 days'],
  ]) {
    await resume('termsheetwar', true)
    const offer = terms === 'founder' ? 'You $3,000,000 · Team $7,000,000 in 90 days' : 'You $500,000 · Team $1,500,000 today'
    await run('termsheetwar', outcome, [{ name: outcome + '-offer', labels: ['Sign one before they both leave.', offer] }])
    await resume('returnoffer')
    const saved = await get()
    assert.equal(saved.outcome, outcome)
    assert.equal(saved.terms, terms)
    await run('returnoffer', outcome, [
      { name: outcome, labels: [ending, payout] },
    ])
    assert.deepEqual((await get()).completed, list)
    await checkFinish(outcome + '-complete', outcome === 'acquired' ? 'Acquired by Apex' : 'Still independent')
  }
}

async function playCampaign() {
  await sampleMemory('initial')
  const evidence = {
    publicbeta: ['Invites away to cart 03.', 'INVITES IN FLIGHT'],
    boardbudget: ['Rush 1/3 · Serve every line', 'Serve Support'],
    morningafter: ['Is this a cause? If not, back away.', 'Take photo', 'AF-C   IN FRAME'],
    paidpilot: ['INVOICE #204', '$500', 'PAID'],
    renewal: ['BANK 30 DAYS', 'RISK 90 DAYS'],
    notafeature: ['SHIFT BACKUP', 'Hold Test and fly forward with the shift boat'],
    secondshift: ['Patch Jobs to Toni'],
    showyourwork: ['H-204', 'Project proof'],
    seriesaroom: ['RIGHT BID  /  SWING LEFT'],
    acquihirerumor: ['Dev stayed  ·  Toni +6s', '1 / 3 safe   ·   Kim leaves next', 'CATCH KIM NEXT'],
    thekeynote: ['HOLD E TO GO LIVE'],
    termsheetwar: ['Sign one before they both leave.', 'You $500,000 · Team $1,500,000 today'],
    returnoffer: ['Independent Series B  ·  You $500,000', 'Team: $1,500,000 today'],
  }
  let beforeActTwo, beforeActThree, beforeActFour, beforeActFive, beforeFinale
  for (const [i, site] of list.entries()) {
    if (i) await press('Enter')
    const start = await tick(1)
    console.log('starting', site, start)
    await sampleMemory('start:' + site)
    const act = ['ACT I', 'ACT II', 'ACT III', 'ACT IV', 'ACT V'][acts.findIndex(act => act.includes(site))]
    assert.ok(start.includes(act + ' · ' + (i + 1) + '/' + list.length))
    assert.doesNotMatch(start, /Skip intro/)
    if (site === 'whiteboard') {
      assert.doesNotMatch(await press('r'), /Skip intro/)
      assert.match(await run(site, 'miss'), /Retry chase/)
      assert.match(await press('e'), /Sprint after the whiteboard!/)
      assert.match(await press('r'), /Skip intro/)
    }
    if (site === 'pitch') {
      await p.reload()
      await load()
      const prompt = await tick(3)
      console.log('reloaded at pitch:', prompt)
      await sampleMemory('reload:pitch')
      assert.match(prompt, /Resume from mission start/)
      await press('e')
      const expired = await run('pitch', 'miss', [
        { name: 'one-seat', labels: ['1 / 2 seats', '$30', '$40', '−$10'] },
      ])
      assert.match(expired, /Time’s up.*Retry seating/)
      await shot('pitch-timeout')
      assert.equal((await get()).round, undefined)
      assert.match(await press('e'), /Seat both bots/)
      await press('r')
    }
    if (site === 'found') {
      assert.match(await run(site, 'miss'), /Retry drive/)
      await shot('found-failed')
      assert.match(await press('e'), /Dodge scooters/)
      await shot('found-retry')
      await press('r')
    }
    if (site === 'publicbeta') {
      assert.ok(start.includes('Use Toni’s launcher. Land one batch in each cart.'))
      await shot('publicbeta-approach')
      assert.match(await run(site, 'miss'), /Retry cart 01/)
      assert.deepEqual((await get()).completed, list.slice(0, i))
      assert.match(await press('e'), /0 \/ 3 landed · 0 \/ 3 misses/)
      await shot('publicbeta-retry')
    }
    if (site === 'incidentreview') {
      assert.match(await run(site, 'miss'), /Retry rollback/)
      assert.deepEqual((await get()).completed, list.slice(0, i))
      assert.doesNotMatch(await press('e'), /Skip intro/)
      await shot('rollback-retry')
      assert.match(await press('r'), /Skip intro/)
      assert.doesNotMatch(await press('e'), /Skip intro/)
    }
    if (site === 'paidpilot') {
      const late = await run(site, 'miss', [
        { name: 'signing', labels: ['Keep holding', 'SIGNING  /  KEEP WALKING'] },
        { name: 'signed', labels: ['SIGNED  /  #204'] },
      ])
      assert.ok(late.includes('Two robots shipped #204. Kim’s signature is safe.'))
      assert.match(late, /Retry return leg/)
      assert.deepEqual((await get()).completed, list.slice(0, i))
      await shot('duplicate-dispatch')
      assert.match(await press('e'), /Sprint to Carmen/)
    }
    if (site === 'renewal') {
      assert.match(await run(site, 'miss'), /ran out of time/)
      assert.equal((await get()).renewal, undefined)
      assert.deepEqual((await get()).completed, list.slice(0, i))
      assert.match(await press('e'), /BANK 30 DAYS/)
      assert.match(await press('r'), /Skip intro/)
      assert.doesNotMatch(await press('e'), /Skip intro/)
    }
    if (site === 'thekeynote') {
      assert.match(await run(site, 'miss'), /Three misses/)
      assert.deepEqual((await get()).completed, list.slice(0, i))
      assert.match(await press('e'), /Shot 1\/4/)
      assert.match(await press('r'), /Skip intro/)
      assert.doesNotMatch(await press('e'), /Skip intro/)
    }
    const cut = site === 'alignment' ? 'safe' : site === 'incidentreview' ? 'jam' : 'ok'
    const frames = evidence[site] ? [{ name: site, labels: evidence[site] }] : []
    if (site === 'podcast') frames.push(
      { name: 'grinder', labels: ['ON AIR', 'MASKING NAME', 'Parallax Research'] },
      { name: 'playback', labels: ['PLAYBACK', 'Our first customer is [bleep].'] },
    )
    if (site === 'pitch') frames.push(
      { name: 'pitch-undo', labels: ['Move undone', '0 / 2 seats', 'Walls & bots stop slides.'] },
      { name: 'both-seats', labels: ['Seat both bots. You can bill for both.', '2 / 2 seats', '$60', '+$20'] },
      { name: 'pitch-bidding', labels: ['A/D or ←/→   Switch choice', 'Take offer  ·  Speed bonus live'] },
      { name: 'pitch-terms', labels: ['A/D or ←/→   Switch choice', 'Sign term sheet'] },
    )
    if (site === 'showyourwork') frames.push(
      { name: 'rewind', labels: ['DAY 30', 'KEPT FOREVER', '←  Rewind to the gold ring'] },
      { name: 'stamp', labels: ['DAY 18', 'Stamp expiry'] },
    )
    if (site === 'acquihirerumor') frames.push({
      name: 'last-shuttle', labels: ['Kim stayed  ·  Toni +6s', '2 / 3 safe   ·   Toni leaves next', 'CATCH TONI NEXT'],
    })
    const next = await run(site, cut, frames)
    console.log('next', next)
    await sampleMemory('end:' + site)
    const progress = await get()
    assert.deepEqual(progress.completed, list.slice(0, i + 1))
    assert.deepEqual(Object.keys(progress.runs), progress.completed)
    assert.ok(progress.runs[site].activeMs > 0, 'No active time for ' + site)
    assert.equal(progress.attempt, undefined)
    if (['whiteboard', 'found', 'pitch', 'publicbeta', 'boardbudget', 'incidentreview', 'morningafter', 'paidpilot', 'renewal', 'thekeynote'].includes(site)) {
      assert.ok(progress.runs[site].errors > 0, 'Missed error in ' + site)
    }
    if (site === 'pitch') beforeActTwo = await get()
    if (site === 'incidentreview') {
      beforeActThree = await get()
      await openCareer()
      await p.locator('.history button').filter({ hasText: 'Everything Is Fine' }).click()
      await p.locator('[data-action="travel"]').click()
      await tick(3)
      await run(site, 'safe')
      assert.deepEqual((await get()).completed, beforeActThree.completed)
      assert.deepEqual((await get()).runs, beforeActThree.runs)
    }
    if (site === 'renewal') assert.deepEqual((await get()).renewal, { days: 90, first: 'dispatch' })
    if (site === 'notafeature') {
      beforeActFour = await get()
      assert.deepEqual(beforeActFour.sprint, { buyer: false })
    }
    if (site === 'seriesaroom') beforeActFive = await get()
    if (site === 'termsheetwar') beforeFinale = progress
  }
  let saved = await get()
  console.log('funded', saved)
  assert.equal(saved.outcome, 'independent')
  assert.equal(saved.terms, 'team')
  assert.equal(saved.company, 'SyncHole')
  assert.equal(saved.round, 1)
  assert.ok(saved.receipt)
  assert.ok(saved.raised <= 8000000 && saved.raised > 7800000)
  const firstRaised = saved.raised
  const firstReceipt = saved.receipt
  assert.equal(saved.best, saved.raised)
  assert.equal(saved.alternative, 'alignment')
  const firstRuns = saved.runs
  const { score, bonus } = campaignScore(Object.values(firstRuns))
  let verifiedLink
  if (verification) {
    const result = await p.request.get('http://localhost:' + port + '/api/campaigns/' + saved.campaign)
    assert.equal(result.status(), 200)
    verifiedLink = (await result.json()).link
    assert.ok(verifiedLink, 'The verifier did not accept the complete campaign')
    await checkFinish('finish', 'Still independent', verifiedLink)
    const viewport = p.viewportSize()
    await p.setViewportSize({ width: 384, height: 140 })
    await tick(2)
    await press('j')
    await p.locator('.history button').last().evaluate(button => button.scrollIntoView())
    await p.locator('[data-action="close"]').click()
    await tick(2)
    await press('m')
    await p.locator('[data-page="career"]').click()
    await p.locator('#career .campaign').scrollIntoViewIfNeeded()
    assert.equal(await p.locator('#career .campaign a').getAttribute('href'), verifiedLink)
    for (const selector of ['#career .campaign a', '#career .campaign button']) {
      assert.ok(await p.locator(selector).evaluate(control => {
        const rect = control.getBoundingClientRect()
        const panel = document.querySelector('#career').getBoundingClientRect()
        return rect.top >= panel.top && rect.bottom <= panel.bottom &&
          control.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2))
      }), selector + ' not visible after scrolled history')
    }
    await shot('share-score')
    await p.locator('[data-action="close"]').click()
    await p.setViewportSize(viewport)
    await tick(2)
    await verification.check(b, verifiedLink, campaignScore(Object.values(firstRuns)), out)
  }
  await p.reload()
  await load()
  await tick(3)
  await openCareer()
  await sampleMemory('reload:funded')
  if (verification) {
    assert.equal(await p.locator('#career .campaign a').getAttribute('href'), verifiedLink)
    assert.equal(await p.locator('#career .campaign button').textContent(), 'Copy link')
  }
  await p.waitForSelector('.fundraising a', { timeout: 5000 })
  const profile = await p.locator('.profile').innerText()
  assert.ok(profile.includes(score.toLocaleString('en-US') + ' pts'))
  assert.ok(profile.includes('$' + bonus.toLocaleString('en-US') + ' bonus'))
  console.log('profile', profile.slice(0, 240))
  assert.match(profile, /seed-funded founder/i)
  assert.match(await p.locator('.profile h2').innerText(), /Founder\s*\/\s*Series B/i)
  assert.match(profile, /synchole/i)
  const receipt = /Independent Series B\s+·\s+You \$500,000\s+·\s+Team \$1,500,000 today/
  assert.match(profile, receipt)
  assert.match(await p.locator('.history button').filter({ hasText: 'Term Sheet War' }).innerText(), receipt)
  assert.ok(profile.includes(saved.raised.toLocaleString('en-US')))
  assert.ok(profile.match(/verified best/i))
  const link = await p.locator('.fundraising a').getAttribute('href')
  assert.ok(link.endsWith(firstReceipt))
  assert.match(profile, /80%/)
  await shot('funded')
  const replayPitch = p.locator('.history button').filter({ hasText: 'The Lead Investor' })
  assert.match(await replayPitch.innerText(), /Replay/)
  await replayPitch.click()
  assert.equal(await p.locator('#stops [data-id="pitch"].selected').count(), 1)
  await p.locator('[data-action="travel"]').click()
  await tick(3)
  await run('pitch', 'small')
  saved = await get()
  assert.equal(saved.round, 0)
  assert.ok(saved.receipt && saved.receipt !== firstReceipt)
  assert.ok(saved.raised <= 3500000 && saved.raised > 3400000)
  assert.equal(saved.best, firstRaised)
  assert.deepEqual(saved.runs, firstRuns)
  assert.deepEqual(saved.completed, list)
  await openCareer()
  if (verification) assert.equal(await p.locator('#career .campaign a').getAttribute('href'), verifiedLink)
  await p.waitForSelector('.fundraising a', { timeout: 5000 })
  const replay = await p.locator('.profile').innerText()
  assert.ok(replay.includes(saved.raised.toLocaleString('en-US')))
  assert.ok(replay.includes(firstRaised.toLocaleString('en-US')))
  assert.equal(await p.locator('.fundraising a').count(), 2)
  assert.match(replay, /90%/)
  await shot('replayed')
  console.log('replay', replay.slice(0, 260))
  await sampleMemory('replay:pitch')
  const page = await ctx.newPage()
  await page.goto('http://localhost:' + port + '/raise/' + firstReceipt)
  await page.setViewportSize({ width: 1920, height: 1080 })
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: out + '/owner.png' })
  await page.locator('summary').click()
  await page.locator('#issue').click()
  await page.waitForFunction(() => document.querySelector('output')?.value?.length === 16)
  const code = await page.locator('output').textContent()
  const guest = await b.newContext({ viewport: { width: 1920, height: 1080 } })
  try {
    const visitor = await guest.newPage()
    const response = await visitor.goto(page.url() + '?amount=123')
    assert.equal(response.status(), 200)
    assert.equal(await visitor.locator('#issue').count(), 0)
    assert.equal(await visitor.locator('h1').textContent(), '$' + firstRaised.toLocaleString('en-US'))
    await visitor.evaluate(() => document.fonts.ready)
    await visitor.screenshot({ path: out + '/public.png' })
    await visitor.locator('summary').click()
    await visitor.locator('input').fill(code)
    await visitor.locator('form button').click()
    await visitor.waitForFunction(() => document.querySelector('output')?.value?.startsWith('Verified'))
    console.log('Ownership code verified once')
    await visitor.screenshot({ path: out + '/verified.png' })
    await visitor.locator('input').fill(code)
    await visitor.locator('form button').click()
    await visitor.waitForFunction(() => document.querySelector('output')?.value?.startsWith('Code invalid'))
    await visitor.reload()
    await visitor.setViewportSize({ width: 390, height: 844 })
    await visitor.evaluate(() => document.fonts.ready)
    await visitor.screenshot({ path: out + '/mobile.png' })
    console.log('Repeat rejected')
  } finally {
    await guest.close()
    await page.close()
  }
  await p.bringToFront()
  // Same deal and first 24 clears, but let the robotaxi escape once.
  await p.evaluate(save => localStorage.setItem('return-offer.progress.v1', JSON.stringify(save)), beforeFinale)
  await p.reload()
  await load()
  assert.match(await tick(3), /ACT V · 25\/25/)
  await press('Enter')
  assert.match(await run('returnoffer', 'miss'), /Retry mission/)
  await press('e')
  await run('returnoffer', 'ok')
  await checkFinish('returnoffer-retry', 'Still independent')
  const retried = await get()
  const retryScore = campaignScore(Object.values(retried.runs))
  assert.equal(retried.runs.returnoffer.errors, firstRuns.returnoffer.errors + 1)
  assert.ok(retried.runs.returnoffer.activeMs > firstRuns.returnoffer.activeMs)
  assert.ok(retryScore.score < score && retryScore.bonus < bonus)
  if (verification) {
    await openCareer()
    assert.equal(await p.locator('#career .campaign a').count(), 0)
    const original = await p.request.get('http://localhost:' + port + '/api/campaigns/' + saved.campaign)
    assert.equal((await original.json()).link, verifiedLink)
  }
  console.log('Same deal, clean vs retry:', { score, bonus }, retryScore)
  await p.evaluate((saved) => {
    saved.completed.push('routine', 'dinner', 'exit', 'theft')
    saved.outfit = 'saltlake'
    saved.angel = 2000
    localStorage.setItem('return-offer.progress.v1', JSON.stringify(saved))
  }, beforeActTwo)
  await p.reload()
  await load()
  await tick(3)
  await openCareer()
  await p.locator('.history button.next').waitFor()
  assert.match(await p.locator('.history button.next').innerText(), /10\s*\/\s*Headcount of One/)
  await press('Escape')
  await press('Enter')
  assert.match(await tick(10 * Number(fpsArg)), /ACT II · 10\/25.*HEADCOUNT OF ONE.*0 \/ 3 muted/)
  console.log('Act I save resumed at Mission 10 with past gigs intact')
  await sampleMemory('resume:act2')
  await p.evaluate((saved) => {
    saved.completed.push('routine', 'dinner', 'exit', 'theft')
    localStorage.setItem('return-offer.progress.v1', JSON.stringify(saved))
  }, beforeActThree)
  await p.reload()
  await load()
  assert.match(await tick(3), /ACT III · 14\/25.*THE MORNING AFTER/)
  await openCareer()
  await p.locator('.history button.next').waitFor()
  assert.match(await p.locator('.history button.next').innerText(), /14\s*\/\s*The Morning After/)
  await press('Escape')
  await press('Enter')
  assert.match(await tick(3), /ACT III · 14\/25.*THE MORNING AFTER/)
  assert.deepEqual((await get()).completed, [...actOne, ...actTwo, 'routine', 'dinner', 'exit', 'theft'])
  console.log('Act II save resumed at Mission 14 with past gigs intact')
  await sampleMemory('resume:act3')
  const pastGigs = ['routine', 'dinner', 'exit', 'theft']
  await p.evaluate(({ saved, pastGigs }) => {
    saved.completed.push(...pastGigs)
    saved.outfit = 'saltlake'
    saved.angel = 2000
    localStorage.setItem('return-offer.progress.v1', JSON.stringify(saved))
  }, { saved: beforeActFour, pastGigs })
  await p.reload()
  await load()
  assert.match(await tick(3), /ACT IV · 18\/25.*RUNWAY WEATHER/)
  await openCareer()
  await p.locator('.history button.next').waitFor()
  assert.match(await p.locator('.history button.next').innerText(), /18\s*\/\s*Runway Weather/)
  await press('Escape')
  await press('Enter')
  assert.match(await tick(3), /ACT IV · 18\/25.*RUNWAY WEATHER/)
  saved = await get()
  assert.deepEqual(saved.completed, [...actOne, ...actTwo, ...actThree, ...pastGigs])
  assert.equal(saved.outfit, 'saltlake')
  assert.equal(saved.angel, 2000)
  assert.equal(saved.receipt, firstReceipt)
  console.log('Act III save resumed at Mission 18 with past gigs intact')
  await sampleMemory('resume:act4')
  await p.evaluate(({ saved, pastGigs }) => {
    saved.completed.push(...pastGigs)
    saved.outfit = 'saltlake'
    saved.angel = 2000
    localStorage.setItem('return-offer.progress.v1', JSON.stringify(saved))
  }, { saved: beforeActFive, pastGigs })
  await p.reload()
  await load()
  assert.match(await tick(3), /ACT V · 22\/25.*ACQUI-HIRE RUMOR/)
  await openCareer()
  await p.locator('.history button.next').waitFor()
  assert.match(await p.locator('.history button.next').innerText(), /22\s*\/\s*Acqui-Hire Rumor/)
  await press('Escape')
  await press('Enter')
  // The shuttle briefing shows only the act number until the chase starts.
  let chase = await tick(3)
  for (let i = 0; i < 20 && !chase.includes('0 / 3 safe'); i++) chase = await tick(+fpsArg)
  assert.match(chase, /ACT V · 22\/25.*ACQUI-HIRE RUMOR.*0 \/ 3 safe/)
  saved = await get()
  assert.deepEqual(saved.completed, [...actOne, ...actTwo, ...actThree, ...actFour, ...pastGigs])
  assert.equal(saved.outfit, 'saltlake')
  assert.equal(saved.angel, 2000)
  assert.equal(saved.receipt, firstReceipt)
  console.log('Act IV save resumed at Mission 22 with past gigs intact')
  await sampleMemory('resume:act5')
}
