// Playwright installs this function in the page. Each mission gets its own
// input state, shared between frames by the recording or campaign driver.
export const actTwo = ['firsthire', 'publicbeta', 'boardbudget', 'incidentreview']
export const actThree = ['morningafter', 'paidpilot', 'renewal', 'notafeature']
export const actFour = ['runwayweather', 'secondshift', 'showyourwork', 'seriesaroom']
export const actFive = ['acquihirerumor', 'thekeynote', 'termsheetwar', 'returnoffer']

export function installMissionInput() {
  // The HUD draws wrapped instructions one line at a time. Match the entire
  // instruction, not a substring that could also occur in dialogue.
  window.hasHudLabel = (lines, text) => lines.some((line, i) => {
    while (i + 1 < lines.length && text.startsWith(line + ' ')) line += ' ' + lines[++i]
    return line === text
  })
  const dodge = { warning: undefined, at: 0, steer: '' }
  window.playMissionFrame = async ({
    site,
    cut,
    i,
    fps,
    time,
    labels,
    down,
    up,
    press,
    drag,
    action,
    approached,
    verified,
    taken,
  }) => {
    const instruction = text => window.hasHudLabel(labels, text)
    const apex = cut.includes('acquired')
    const premium = cut.includes('founder') || (apex && !cut.includes('team'))
    const founderChoices = {
    }
    if (site === 'returnoffer') {
      if (action === 0 && time > .55) {
        down('KeyW')
        down('ShiftLeft')
        action++
      } else if (cut === 'miss') {
        // The cab waits for the first step, so take one and stop.
        up('KeyW')
        up('ShiftLeft')
      } else if (action === 1 && labels.includes('Flag down robotaxi')) {
        up('KeyW')
        up('ShiftLeft')
        press('KeyE')
        action++
      } else if (labels.includes('Dance now') && time - verified > .25) {
        press('KeyE')
        verified = time
      } else if (instruction('Recover the demo laptop.') || instruction('Give the laptop to the new intern.') ||
          instruction('Meet Asha at the bell.')) {
        if (labels.includes('Take laptop') || labels.includes('Hand laptop to Asha') || labels.includes('Ring together')) {
          up('KeyW')
          press('KeyE')
        } else down('KeyW')
      }
    } else if (site === 'termsheetwar') {
      // [goal, direction, lawn width to cross]. A lawyer on the way costs an error and a second.
      const legs = [
        ['Pick one thing to add. It goes in both deals.', premium ? 'A' : 'D', 0],
        ['Show what you added to either side.', 'A', premium ? 3.7 : 8.3],
        ['Run the Series B bid to Apex.', 'D', 12],
        ['Run the Apex bid to Series B.', 'A', 12],
        ['Compare both deals, then meet Mei.', 'D', 4],
        ['Sign one before they both leave.', apex ? 'D' : 'A', 14],
      ]
      const leg = cut === 'miss' ? 0 : legs.findIndex(([goal]) => instruction(goal)) + 1
      if (action !== leg) {
        action = leg
        verified = time
      }
      const prompts = ['Take the bigger cut', 'Pay the team today', 'Show Series B your terms', 'Ask Apex for more',
        'Ask Series B for more', 'Take final papers', 'Sign Series B', 'Sell to Apex', 'Call them back']
      let keys = ''
      if (labels.some(label => prompts.includes(label))) {
        if (time - taken > .4) {
          press('KeyE')
          taken = time
        }
      } else if (leg) {
        const [goal, side, width] = legs[leg - 1]
        const t = time - verified
        const across = width / 7.92 + .3
        keys = leg === 1 ? 'W' + side : t < across ? side :
          goal.includes('Mei') ? 'W' : 'W' + side
      }
      for (const key of 'WASD') (keys.includes(key) ? down : up)('Key' + key)
      ;(keys ? down : up)('ShiftLeft')
    } else if (site === 'firsthire') {
      const count = labels.find(label => /^\d \/ 3 muted/.test(label))
      if (count && cut !== 'miss') {
        const muted = Number(count[0])
        if (muted > action) {
          up('KeyW')
          action = muted
          verified = i
          if (muted === 3) {
            up('KeyA')
            up('KeyD')
          } else down(muted === 1 ? 'KeyS' : 'KeyD')
        } else if (muted === 0) {
          if (!approached) approached = i
          if (i - approached === Math.round(0.45 * fps)) down('KeyW')
        } else if (muted === 1) {
          // Double back behind the next cart: center, then left.
          const back = Math.round(2 * fps)
          if (i - verified === back) {
            up('KeyS')
            down('KeyA')
          }
          if (i - verified === back + Math.round(0.59 * fps)) {
            up('KeyA')
            down('KeyW')
          }
        } else if (muted === 2) {
          // Walk right into the doorway, sidestep left from each of the three charges, then walk back.
          const dodging = labels.includes('STEP ASIDE')
          const returning = labels.includes('STAND IN THE DOORWAY')
          if (dodging) down('KeyA')
          else up('KeyA')
          if (returning) down('KeyD')
          else up('KeyD')
        }
      }
    } else if (site === 'publicbeta') {
      const aiming = instruction('Pull back to reach cart 01.')
      if (!action && !aiming) {
        down('KeyW')
        if (instruction('Use invite launcher')) {
          up('KeyW')
          press('KeyE')
          action++
        }
      } else if (aiming || action === 2) {
        if (action !== 2) {
          action = 2
          verified = i
        }
        const at = t => i - verified === Math.round(t * fps)
        if (cut === 'miss') {
          // Firing without drawing the launcher must fall short every time.
          if (at(.45) || at(2.45) || at(5.35)) press('KeyE')
        } else {
          // Pull to the parked cart, steer to the slow one, then lead the fast one.
          if (at(.5) || at(3.1) || at(5.8)) down('KeyS')
          if (at(1.1) || at(4) || at(6.7)) up('KeyS')
          if (at(2.7)) down('ArrowRight')
          if (at(3.29)) up('ArrowRight')
          if (at(5.7)) down('KeyA')
          if (at(7.1)) up('KeyA')
          if (at(1.4) || at(4.3) || at(7.55)) press('KeyE')
        }
      }
    } else if (site === 'morningafter') {
      const at = t => i === Math.round(t * fps)
      if (at(.4)) down('KeyW')
      if (at(.9)) up('KeyW')
      if (at(1.3) || at(2.8)) press('KeyE')
      if (at(4)) down('KeyA')
      if (at(5.42)) up('KeyA')
      if (at(5.75) || at(7.25)) press('KeyE')
      if (at(9)) down('KeyD')
      if (at(11.45)) {
        up('KeyD')
        down('KeyW')
      }
      if (at(11.77)) up('KeyW')
      if (at(12.15)) press('KeyE')
      if (at(13.45)) down('KeyD')
      if (at(13.9)) up('KeyD')
      if (at(15.4)) press('KeyE')
      if (at(16.7)) down('KeyD')
      if (at(17.4)) {
        up('KeyD')
        down('KeyW')
      }
      if (at(17.65)) up('KeyW')
      if (at(18.2) || at(19.7)) press('KeyE')
      action = 1
    } else if (site === 'notafeature') {
      if (!action) {
        down('KeyW')
        if (labels.includes('Launch test drone')) {
          up('KeyW')
          press('KeyE')
          action++
        }
      } else if (labels.includes('SHIFT BACKUP')) {
        if (!verified) verified = i
        const at = t => i - verified === Math.round(t * fps)
        const relay = cut.endsWith('relay-notafeature')
        const out = relay ? 'KeyD' : 'KeyA'
        const back = relay ? 'KeyA' : 'KeyD'
        if (at(.35)) down(out)
        if (at(1.35)) {
          up(out)
          down('KeyW')
        }
        if (at(1.57)) up('KeyW')
        const escort = start => {
          if (at(start)) {
            down('KeyE')
            down('KeyW')
          }
          if (at(start + 2.6)) {
            up('KeyE')
            up('KeyW')
          }
        }
        if (relay) escort(1.8)
        else {
          // Scan the receipt, then intercept the duplicate across the bay.
          if (at(2)) press('KeyE')
          if (at(2.35)) down('KeyW')
          if (at(3.35)) up('KeyW')
          if (at(3.8)) press('KeyE')
        }
        const cross = relay ? 4.9 : 4.25
        if (at(cross)) down(back)
        if (cut.endsWith('-notafeature')) {
          // Hover for the dashboard feed and return to the launch pad.
          if (at(cross + 1)) up(back)
          if (at(cross + 1.65)) down('KeyE')
          if (at(cross + 3.25)) up('KeyE')
          if (at(cross + 3.75)) down('KeyS')
          if (at(cross + 4.97)) up('KeyS')
          if (at(cross + 6.25)) press('KeyE')
        } else {
          // Meet the relief boat, then fly alongside it through the handoff.
          if (at(4.25)) down('KeyS')
          if (at(5.66)) up('KeyS')
          if (at(6.66)) up('KeyD')
          escort(7.2)
          if (at(10.3)) {
            down('KeyA')
            down('KeyS')
          }
          if (at(11.71)) up('KeyA')
          if (at(11.93)) up('KeyS')
          if (at(12.6)) press('KeyE')
        }
      }
    } else if (site in founderChoices || site === 'renewal' || site === 'showyourwork' ||
      site === 'boardbudget' || site === 'thekeynote') {
      if (action === 0) {
        if (!taken) {
          down('KeyW')
          taken = 1
        }
        if (labels.includes(site === 'thekeynote' ? 'Direct the broadcast' : 'Use workstation')) {
          up('KeyW')
          press('KeyE')
          action = 1
          taken = 0
        } else if (instruction('Run to a crew’s phone and stay in its ring.')) {
          // Walking up starts the phones without the workstation.
          up('KeyW')
          action = 1
          taken = 0
        }
      } else if (site === 'boardbudget') {
        // Follow the on-screen directions, as a new player would. Only the hires are scripted.
        const hires = cut.includes('split') ? ['Sales', 'Support'] : ['Support', 'Refunds']
        const hiring = instruction('Hire for the longest line') || instruction('Hire for one more window')
        const way = labels.find(text => /^(UP|DOWN|LEFT|RIGHT)\b.* TO [A-Z]+$/.test(text))
        const useful = labels.some(text => (cut.includes('split') ? /^Serve (Sales|Support|Refunds)$/ :
          /^(Serve|Spend reserve on) (Sales|Support|Refunds)$/).test(text))
        const mistaken = action === 2 && !taken && instruction('Already staffed')
        const target = hires[action - 1]
        const teams = ['Sales', 'Support', 'Refunds']
        const near = teams.findIndex(team => instruction('Serve ' + team) || instruction('Hire for ' + team))
        if (near >= 0) approached = near
        const act = mistaken || (hiring ? instruction('Hire for ' + target) : useful)
        const walk = { KeyW: 'UP', KeyS: 'DOWN', KeyA: 'LEFT', KeyD: 'RIGHT' }
        const start = !hiring && !way && labels.includes('WASD / ARROWS TO A GOLD RING')
        for (const [key, direction] of Object.entries(walk)) {
          const go = !act && (hiring ? key === (teams.indexOf(target) < approached ? 'KeyA' : 'KeyD') :
            way ? way.split(' TO ')[0].includes(direction) : start && key === 'KeyW')
          if (go) down(key)
          else up(key)
        }
        if (act && time - verified >= .3) {
          press('KeyE')
          verified = time
          if (hiring) action++
          if (mistaken) taken = 1
        }
      } else if (site === 'thekeynote') {
        // Shots: turn the tripod, body-block the copy, circle gold, then hold the live cut.
        const goal = labels.find(label => /^Shot \d\/4/.test(label)) ?? ''
        const shot = Number(goal[5]) || 0
        const cue = labels.find(label => /^(LIVE|TURN|GOLD CUT|TWO ROBOTS|BLOCK|CIRCLE|KEEP|HOLD|LET GO|STAY|STEP)/.test(label)) ?? ''
        const cover = cut.includes('cover') && shot === 1
        const save = cut.includes('save') && shot === 4
        const missed = labels.some(label => /\bmiss(es)? left\b/.test(label))
        const keys = new Set()
        if (shot !== taken) {
          taken = shot
          verified = 0
          action = 1
        }
        if (shot === 1) {
          if (cue.startsWith('LIVE') && (cover || cut === 'miss')) action = 2
          if (cut === 'miss' && missed && !cue.startsWith('LIVE')) action = 1
          const turn = cue.endsWith('LEFT') ? 'ArrowLeft' : cue.endsWith('RIGHT') ? 'ArrowRight' : ''
          if (turn && action !== 2) keys.add(turn)
        } else if (shot === 2) {
          // Step off the mark, then cut the copy off on whichever side it tries next.
          const waiting = /^BLOCK (LEFT|RIGHT)$/.test(cue)
          const side = cue.endsWith('LEFT') ? -1 : cue.endsWith('RIGHT') ? 1 : Math.sign(action)
          if (!verified || (waiting && time - verified > .5)) {
            verified = time
            action = side
          } else if (Math.sign(action) !== side) {
            verified = time
            action = side * 2
          }
          if (time - verified < (Math.abs(action) === 2 ? 1.25 : .25)) keys.add(side < 0 ? 'ArrowLeft' : 'ArrowRight')
        } else if (shot === 3) {
          if (cue.endsWith('LEFT')) action = -1
          if (cue.endsWith('RIGHT')) action = 1
          keys.add(action < 0 ? 'KeyA' : 'KeyD')
        } else if (shot === 4) {
          if (cue.startsWith('HOLD') && !verified) {
            press('KeyE')
            verified = time
          }
          if (cue.startsWith('LIVE') || cue.startsWith('HOLD')) keys.add('KeyE')
          if (cue.startsWith('STAY')) verified = 0
        }
        if ((cover && missed) || save) {
          keys.clear()
          if (!approached) approached = time
          if (time - approached > .9) press('Space')
        }
        for (const key of ['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD', 'KeyE']) {
          if (keys.has(key)) down(key)
          else up(key)
        }
      } else if (site === 'showyourwork') {
        if (labels.includes('Project proof')) {
          // Try a leaky projection, clear the top row, then make room for the small mask.
          const moves = ['KeyE', 'KeyW', 'KeyW', 'Space', 'KeyA', 'Space', 'KeyS', 'KeyS', 'Space', 'Space', 'KeyA', 'KeyE']
          if (!verified) verified = time
          const key = moves[action - 1]
          if (key && time - verified > (action === 2 || key === 'KeyE' ? 0.95 : key === 'Space' ? 0.27 : 0.48)) {
            press(key)
            verified = time
            action++
          }
        } else if (labels.includes('Scrub forward  →')) {
          if (time - verified > 0.65) down('KeyD')
        } else if (labels.includes('KEPT FOREVER')) {
          up('KeyD')
          if (!approached) approached = time
          if (labels.includes('Stamp expiry')) {
            up('KeyA')
            if (!taken) taken = time
            if (time - taken > 0.7) press('KeyE')
          } else if (time - approached > 1.25) down('KeyA')
        }
      } else if (site === 'renewal') {
        const offer = labels.includes('BANK 30 DAYS')
        const risk = labels.includes('The 30-day offer is gone.')
        const connected = labels.some(text => text.startsWith('ON THE LINE'))
        const bank = cut.includes('bridge')
        const ready = labels.includes(bank ? 'Bank 30 days' : 'Risk it for 90 days')
        const playing = offer || risk || connected || labels.some(text => text.startsWith('INVOICE +'))
        // Take the invoice and Dispatch on the left, then cross to the desk or Shift.
        const giveUp = risk && cut.split('-')[0].endsWith('miss')
        const move = !playing || (offer ? ready : connected && !giveUp) ? '' : offer ? 'KeyD' : risk && !giveUp ? '' : 'KeyA'
        for (const key of ['KeyA', 'KeyD']) if (key !== move && taken) up(key)
        taken = move ? 1 : 0
        if (move) down(move)
        if (offer && ready) press('KeyE')
      } else {
        const choice = founderChoices[site][action - 1]
        if (choice && (instruction(choice[0]) || instruction('E   ' + choice[0]))) {
          if (!verified) verified = time
          if (time - verified >= .75) {
            if (choice[1] && !taken) {
              press(choice[1])
              taken = 1
            } else {
              press('KeyE')
              action++
              taken = verified = 0
            }
          }
        }
      }
    } else if (site === 'runwayweather') {
      // Play from the cue alone, using arrows on the buyer route and A/D otherwise.
      const [left, right] = cut.includes('buyer') ? ['ArrowLeft', 'ArrowRight'] : ['KeyA', 'KeyD']
      const plan = instruction('Pick how to cover the quarter.')
      const cue = !plan && labels.find(label => /^(LEFT|RIGHT) TO /.test(label))
      const want = !cue || cut === 'miss' && action ? 0 : cue.startsWith('LEFT') ? -1 : 1
      if (want !== taken) {
        if (taken) up(taken < 0 ? left : right)
        if (want) down(want < 0 ? left : right)
        taken = want
      }
      if (plan) {
        if (!verified) verified = time
        if (cut.includes('buyer') && !approached && time - verified > 1) {
          press(right)
          approached = 1
        } else if (time - verified > 2 && !action) {
          press('KeyE')
          action = 1
        }
      } else if (action && labels.some(label => label.includes('Cloud burst · ')) && time - verified > 6) {
        press('KeyE')
        verified = time
      }
    } else if (site === 'paidpilot') {
      const running = instruction('Sprint to Carmen before #204 ships twice.')
      const retry = cut.endsWith('retry-paidpilot')
      if (action === 0 && !running) {
        if (!taken) {
          down('KeyW')
          taken = 1
        }
        if (labels.includes('Take dispatch slip')) {
          press('KeyE')
          down('ShiftLeft')
          action++
        }
      } else if (action === 1 && labels.includes('Hold to match stride')) {
        up('ShiftLeft')
        down('KeyE')
        action++
      } else if (action === 2 && labels.includes('SIGNED  /  #204')) {
        up('KeyE')
        up('KeyW')
        action++
      } else if (action === 4 && labels.includes('MISSION FAILED')) {
        up('KeyW')
        up('ShiftLeft')
        if (!verified) verified = time
        if (retry && time - verified > 3.5) {
          press('KeyE')
          action = 0
        }
      } else if ((action === 0 || action === 3) && running && cut !== 'miss') {
        // A late start puts the coffee customer directly in the sprint lane.
        if (!verified) verified = time
        if (!retry || action === 0 || time - verified > 0.5) {
          down('KeyW')
          down('ShiftLeft')
          action = 4
          verified = 0
        }
      } else if (action === 4 && labels.includes('PAID')) {
        up('KeyW')
        up('ShiftLeft')
        action++
      }
    } else if (site === 'seriesaroom') {
      const touch = cut.includes('thumb')
      const swing = (left) => touch ? window.thumb(left ? 'left' : 'right') : down(left ? 'KeyA' : 'KeyD')
      if (!action) {
        if (touch) await window.thumb('run')
        else down('KeyW')
        action++
      } else if (action === 1 && labels.includes('Start projector')) {
        if (touch) {
          await window.thumb('stop')
          await window.thumb('act')
        } else {
          up('KeyW')
          press('KeyE')
        }
        action++
      } else if (action === 2 && labels.includes('BOTH PADDLES UP AT ONCE')) {
        await swing(true)
        action++
      } else if (action >= 3 && action <= 7) {
        const moving = action % 2 === 1
        const left = action === 3 || action === 4 || action === 7
        const cue = moving ? (left ? 'LEFT' : 'RIGHT') + '  /  RELEASE NOW'
          : left ? 'LEFT BID  /  SWING RIGHT' : 'RIGHT BID  /  SWING LEFT'
        if (labels.includes(cue)) {
          if (!verified) verified = time
          if (time - verified >= (moving ? 0.11 : 0.4)) {
            if (!moving) await swing(!left)
            else if (touch) await window.thumb('stop')
            else up(left ? 'KeyA' : 'KeyD')
            approached = time
            verified = 0
            action++
          }
        }
      }
    } else if (site === 'incidentreview') {
      const [left, right] = cut.includes('arrows') ? ['ArrowLeft', 'ArrowRight'] : ['KeyA', 'KeyD']
      const pull = labels.includes('Hold and move left')
      const running = labels.some(label => /^0:\d\d\.\d$/.test(label))
      if (!action && cut !== 'miss' && running) {
        down(cut.includes('safe') ? left : right)
        action = 1
      } else if (action === 1 && labels.includes('Hold to stop feed')) {
        up(left)
        down('KeyE')
        action = 2
      } else if (action === 2 && instruction('Move right to the rollback switch →')) {
        up('KeyE')
        down(right)
        action = 1
      } else if (action === 1 && pull) {
        up(right)
        down('KeyE')
        action = 3
        verified = time
      } else if (action === 3 && (cut.includes('jam') && !taken ? instruction('Too late. Let go!') : time - verified > 0.25)) {
        down(left)
        action = 4
      } else if (action === 4 && instruction('Jammed! Let go and try again.')) {
        up(left)
        verified = time
        taken = 1
        action = 5
      } else if (action === 4 && !running) {
        up(left)
        up('KeyE')
        action = 6
      } else if (action === 5 && time - verified > 0.9) {
        up('KeyE')
        down(right)
        action = 1
      }
    } else if (site === 'acquihirerumor' && cut !== 'miss') {
      // Sprint straight to Dev, swing right to Kim, then double back to Toni.
      const safe = labels.find(label => label.includes('/ 3 safe'))
      if (action === 0 && safe) {
        down('ShiftLeft')
        down('KeyW')
        action++
      } else if ((action === 1 && safe?.startsWith('1')) || (action === 3 && safe?.startsWith('2'))) {
        up('KeyW')
        down(action === 1 ? 'KeyO' : 'KeyI')
        // Match Game.frame's capped simulation step, even in low-fps captures.
        const dt = Math.min(1 / fps, .084)
        verified = i + Math.ceil((action === 1 ? .78 : 1.52) / dt)
        action++
      } else if ((action === 2 || action === 4) && i >= verified) {
        up(action === 2 ? 'KeyO' : 'KeyI')
        down('KeyW')
        action++
      } else if (action === 5 && !safe) {
        up('KeyW')
        up('ShiftLeft')
        action++
      }
    } else if (site === 'podcast') {
      const at = (t) => i === Math.round(t * fps)
      if (at(0.54)) {
        down('KeyW')
        down('KeyX')
      }
      if (at(4.98)) {
        up('KeyW')
        up('KeyX')
      }
      if (action === 0 && labels.includes('Sit down and record')) {
        if (!verified) verified = time
        if (time - verified > 0.9) {
          press('KeyE')
          verified = 0
          action++
        }
      } else if (action) {
        const turn = labels.includes('← SWING LEFT') ? 'ArrowLeft' : labels.includes('SWING RIGHT →') ? 'ArrowRight' : 0
        if (taken !== turn) {
          if (taken) up(taken)
          if (turn) down(turn)
          taken = turn
        }
      }
    } else if (site === 'pitch') {
      const choice = (label, idx, next, key = true, delay = 1.53) => {
        if (action === idx && labels.includes(label)) {
          approached = time
          action++
        }
        if (action === idx + 1 && time - approached > 0.68) {
          if (key) press('KeyD')
          action++
        }
        if (action === idx + 2 && time - approached > delay) {
          press('KeyE')
          action = next
        }
      }
      if (!action && time > 0.22) {
        down('KeyW')
        action = 1
      } else if (action === 1 && labels.includes('Start one-minute pitch')) {
        up('KeyW')
        approached = time
        action++
      } else if (action === 2 && time - approached > 0.33) {
        press('KeyE')
        action++
      } else if (action === 3 && labels.includes('Warm-up: seat both bots')) {
        if (!taken) approached = time
        if (!taken || taken < 3 && time - approached > 1.2) {
          if (taken) press(taken === 1 ? 'KeyD' : 'KeyS')
          approached = time
          taken++
        }
      } else if (action === 3 && labels.includes('Seat both bots')) {
        taken = 0
        approached = time
        action++
      } else if (action === 4 && cut.includes('hint')) {
        // Solve the board from its own hints alone.
        const key = labels.map(label => /^Stuck\? Next, press (\w)/.exec(label)?.[1]).find(Boolean)
        if (key && time - approached > 1) {
          press('Key' + key)
          approached = time
        } else if (labels.includes('Meeting in progress')) action = 11
      } else if (action === 4 && time - approached > .92 && !cut.includes('late')) {
        const slides = ['KeyA', 'KeyE', 'ArrowUp', 'KeyD', 'ArrowDown', 'ArrowLeft', 'KeyS', 'KeyA']
        if (taken < (cut.startsWith('miss-') || cut === 'miss' ? 5 : slides.length)) {
          press(slides[taken++])
          approached = time
        }
        if (taken === slides.length) action = 11
      }
      choice('Start the bidding', 11, 14, false, 1.55)
      const bids = labels.filter((label) => /^\$[0-9]+[kM] (GPU|in |of |cash|−)/.test(label))
      const cash = (label) => {
        if (!label.includes('cash') && !label.includes('fee')) return 0
        const [gross, fee = 0] = Array.from(label.matchAll(/\$(\d+)k/g), (m) => +m[1])
        return gross - fee
      }
      for (let j = 0; j < 4; j++) {
        const idx = 14 + j * 3
        if (action === idx && bids.length === 2) {
          approached = time
          action++
        } else if (action === idx + 1 && time - approached > 0.71 && bids.length === 2) {
          if (cash(bids[1]) > cash(bids[0])) press(j % 2 ? 'ArrowLeft' : 'ArrowRight')
          console.log('bid', j, bids)
          action++
        } else if (action === idx + 2 && time - approached > 1.6 + j * 0.21) {
          press('KeyE')
          action++
          break
        }
      }
      choice('Sign term sheet', 26, 29, !cut.includes('small'), 2.36)
    } else if (site === 'found') {
      if (labels.includes('Resign from Parallax') && time > 1.31 && !action) {
        press('KeyE')
        action++
        approached = time
      } else if (labels.includes('File incorporation papers')) {
        if (!verified) verified = time
        if (time - verified > 0.57 && action === 1) {
          press('KeyD')
          action++
        }
        if (time - verified > 1.39 && action === 2) {
          press('KeyE')
          action++
          verified = 0
        }
      } else if (instruction('Collect the production laptop.') && action === 3) {
        down('KeyW')
        action++
      } else if (labels.includes('Take laptop') && action === 4) {
        press('KeyE')
        action++
      } else if (labels.includes('Connect to robot') && action === 5) {
        up('KeyW')
        press('KeyE')
        action++
      } else if (labels.some((t) => t.endsWith('Send to Devin')) && action === 6) {
        if (!verified) verified = time
        if (time - verified > 0.9 && cut.includes('review') && !taken) {
          press('KeyD')
          taken = time
        }
        if (time - verified > 3.25) {
          press('KeyE')
          verified = 0
        }
      } else if (labels.includes('Merge and deploy') && action === 6) {
        if (!verified) verified = time
        if (time - verified > 3.2) {
          press('KeyE')
          verified = 0
        }
      } else if (labels.includes('Start field test') && action === 6) {
        press('KeyE')
        action++
        if (!cut.includes('miss')) down('KeyW')
        approached = time
      } else if (action === 7) {
        const t = time - approached
        if (!cut.includes('miss')) {
          down('KeyA', (t > 0.4 && t < 1.05) || (t > 4.37 && t < 5.06))
          down('KeyD', (t > 2.22 && t < 2.91) || (t > 6.21 && t < 6.56))
        }
        if (labels.includes('Unmute agent')) {
          up('KeyW')
          action++
          approached = time
        }
      } else if (action === 8 && time - approached > 1.08) {
        press('KeyE')
        action++
      }
    } else if (site === 'secondshift') {
      const route = [
        ['Unplug Kim', 'ArrowUp'], ['Take Jobs cable', 'ArrowDown', 1],
        ['Patch Jobs to Toni', 'ArrowUp'], ['Unplug Toni'],
        ['Take Audit cable', 'ArrowDown', 1], ['Patch Audit to Dev', 'ArrowUp'], ['Unplug Dev'],
        ['Take Outage cable', 'ArrowDown', -2], ['Patch Outage to Kim', 'ArrowUp'],
      ]
      const move = route[action]
      if (move && (action || labels.includes('Unplug an amber post.'))) {
        const [prompt, rail, columns = 0] = move
        const t = time - approached - 0.35
        if (t >= 0 && !verified) {
          // Cut diagonally across the deck, then finish the run along the rail.
          const crossing = columns && t < Math.abs(columns) * 3.6 / 4.32 + 0.2
          if (!crossing && labels.includes(prompt)) {
            for (const key of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) up(key)
            verified = time
          } else {
            if (columns) down(columns > 0 ? 'ArrowRight' : 'ArrowLeft', !!crossing)
            if (rail) down(rail, !crossing || t < 0.64)
          }
        } else if (verified && time - verified > 0.55) {
          press('KeyE')
          action++
          approached = time
          verified = 0
        }
      }
    } else if (site === 'alignment') {
      const keys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']
      const hold = (...held) => keys.forEach(key => (held.includes(key) ? down : up)(key))
      const catching = instruction('Catch 15T of weights. Dodge the red NaNs.')
      const stage = catching ? 1 : labels.includes('Take photo') ? 3
        : instruction('Sneak to the photo spot. Stop while the eye is open.') ? 2
        : instruction('Walk to the yellow plug to grab the cable.') ? 4
        : /^Pull the cable to relay \d\.$/.test(labels.find(label => label.startsWith('Pull the cable')) ?? '')
          ? 4 + Number(labels.find(label => label.startsWith('Pull the cable')).at(-2)) : 0
      if (stage && stage !== taken) {
        taken = stage
        approached = time
      }
      const t = time - approached
      if (stage === 1) {
        // Two small weights, then every big one.
        const walks = [[0.42, 0.72, -1], [1.87, 2.12, 1], [3.32, 3.84, 1], [4.77, 5.57, -1],
          [6.18, 6.98, 1], [7.57, 8.37, -1], [8.87, 9.67, 1]]
        const walk = cut !== 'miss' && walks.find(([from, to]) => t >= from && t < to)
        hold(walk && (walk[2] > 0 ? 'ArrowRight' : 'ArrowLeft'))
      } else if (stage === 2) hold(labels.includes('GO') && 'ArrowUp')
      else if (stage === 3) {
        hold()
        if (labels.includes('CHEATING') && t > 0.5 && time - verified > 0.5) {
          press('KeyE')
          verified = time
        }
      } else if (stage === 4 || stage === 5) hold('ArrowUp')
      // Round relay 1, then pass behind the plug to keep the cable clear.
      else if (stage === 6) hold(t < 0.35 ? 'ArrowUp' : t < 0.76 ? 'ArrowLeft' : 'ArrowDown')
      else if (stage === 7) hold(t < 0.85 ? 'ArrowDown' : t < 1.66 ? 'ArrowRight' : 'ArrowUp')
      else if (!labels.includes('Confirm decision')) {
        hold()
        verified = 0
      } else if (labels.includes('Confirm decision')) {
        if (!verified) verified = time
        if (cut.includes('safe') && !action && time - verified > 0.65) {
          press('KeyD')
          action++
        }
        if (time - verified > 1.52) press('KeyE')
      }
    } else if (site === 'driver') {
      if (labels.includes('Get behind the wheel') && !action) {
        press('KeyE')
        action++
        down('KeyW')
      } else if (instruction('Hold Space to stop in the box.') && action % 2 === 1) {
        down('Space')
        up('KeyW')
        action++
      } else if (instruction('Yield to the other autonomous vehicle.')) {
        approached = time
      } else if (instruction('W to drive. Stop in the green box.') && action === 2 && approached) {
        up('Space')
        down('KeyW')
        action++
      } else if (labels.includes('Sign Parallax offer') && action === 4) {
        up('Space')
        press('KeyE')
        action++
      }
    } else if (site === 'labels') {
      if (i === Math.round(8.8 * fps)) {
        down('KeyW')
        down('ShiftLeft')
      }
      if (labels.includes('Raise camera') && action % 2 === 0) {
        press('KeyE')
        action++
        approached = time
      } else if (action === 3 && time - approached > 0.65 && !verified) {
        press('KeyD')
        verified = time
      } else if (labels.includes('Take photo') && time - approached > 1.37 && action % 2 === 1) {
        press('KeyE')
        action++
        if (action === 6) {
          up('KeyW')
          up('ShiftLeft')
        }
      }
    } else if (site === 'thermal') {
      if (i === Math.round(7.1 * fps)) {
        down('KeyW')
        down('ShiftLeft')
      }
      if (labels.includes('Hold to throw breaker') && action % 2 === 0) {
        down('KeyE')
        action++
      } else if (!labels.includes('Hold to throw breaker') && action % 2 === 1) {
        up('KeyE')
        action++
      }
    } else if (site === 'whiteboard') {
      if (!cut.includes('miss')) {
        const touch = cut.includes('thumb')
        // A newcomer reads the objective before running after the board.
        if (i === Math.round((cut.startsWith('late') ? 9 : 4.4) * fps)) {
          if (touch) await window.thumb('run')
          else {
            down(cut.includes('arrows') ? 'ArrowUp' : 'KeyW')
            down('ShiftLeft')
          }
        }
        if (action === 0 && labels.includes('Grab the whiteboard')) {
          if (touch) {
            await window.thumb('stop')
            await window.thumb('act')
          } else {
            up(cut.includes('arrows') ? 'ArrowUp' : 'KeyW')
            up('ShiftLeft')
            press('KeyE')
          }
          action = 1
          approached = time
        }
        if (action === 1 && time - approached > 2.07 && labels.includes('Invert tree')) {
          if (touch) await window.thumb('act')
          else press('KeyE')
          action = 2
          verified = time
        }
      }
    } else {
      if (action === 4) {
        // Read only the HUD, like a player: follow each warning's direction after a short delay.
        const warning = labels.find((t) => /GO (?:LEFT|RIGHT)$/.test(t))
        if (warning !== dodge.warning) dodge.at = time
        dodge.warning = warning
        const steer = warning && time - dodge.at >= 0.45 ? warning.split(' ').at(-1).toLowerCase() : ''
        if (steer !== dodge.steer) {
          if (cut.includes('thumb')) await window.thumb('steer' + steer)
          else {
            if (dodge.steer) up(dodge.steer === 'left' ? 'KeyA' : 'KeyD')
            if (steer) down(steer === 'left' ? 'KeyA' : 'KeyD')
          }
          dodge.steer = steer
        }
      }
      if (cut.includes('thumb')) {
        if (i === Math.round(0.4 * fps)) await window.thumb('run')
        if (action === 0 && labels.includes('Open trunk')) {
          action = 1
          approached = time
          await window.thumb('stop')
          await window.thumb('act')
        } else if (action === 1 && time - approached > 2.14 && labels.some((t) => t.startsWith('Dance to'))) {
          action = 2
          verified = time
          await window.thumb('act')
        } else if (action === 2 && time - verified > 3.74 && labels.includes('Take laptop')) {
          action = 3
          taken = time
          await window.thumb('act')
        } else if (action === 3 && time - taken > 1.6) {
          action = 4
          await window.thumb('run')
        } else if (action === 4 && labels.includes('Deliver laptop')) {
          action = 5
          await window.thumb('stop')
          await window.thumb('act')
        }
      } else {
        if (i === Math.round(0.4 * fps)) {
          down('KeyW')
          down('ShiftLeft')
        }
        if (action === 0 && labels.includes('Open trunk')) {
          action = 1
          approached = time
          up('KeyW')
          up('ShiftLeft')
          press('KeyE')
        } else if (action === 1 && time - approached > 2.14 && labels.some((t) => t.startsWith('Dance to'))) {
          action = 2
          verified = time
          press('KeyE')
        } else if (action === 2 && time - verified > 3.74 && labels.includes('Take laptop')) {
          action = 3
          taken = time
          press('KeyE')
        } else if (action === 3 && time - taken > 1.6) {
          action = 4
          down('KeyW')
          down('ShiftLeft')
        } else if (action === 4 && labels.includes('Deliver laptop')) {
          action = 5
          up('KeyW')
          up('ShiftLeft')
          press('KeyE')
        }
      }
      if (cut.includes('carry') && action === 4) {
        const at = (t) => i === Math.round(t * fps)
        const ease = (a, b) => {
          const t = Math.min(1, Math.max(0, (time - a) / (b - a)))
          return t * t * (3 - 2 * t)
        }
        if (at(22.08)) {
          press('KeyB')
          up('ShiftLeft')
          down('KeyX')
        }
        if (at(25.39)) {
          up('KeyX')
          down('ShiftLeft')
        }
        if (at(27.21)) press('KeyB')
        drag(0, -0.87 * ease(22.33, 23.48) + 0.87 * ease(24.5, 25.66))
        if (at(29.34)) press('Space')
      }
    }
    return { action, approached, verified, taken }
  }
}
