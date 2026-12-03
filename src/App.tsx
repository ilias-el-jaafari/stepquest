import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { haversine, type LatLon } from './geo/geo.ts'
import { useI18n } from './i18n/index.ts'
import { useDestinationSearch } from './app/useDestinationSearch.ts'
import type { Suggestion } from './geocode/photon.ts'
import { nearestStreet, avoidedPolylines, streetNames } from './routing/safety.ts'
import { addAvoid, removeAvoid, saveAvoid } from './ui/avoidList.ts'
import { Onboarding } from './ui/Onboarding.tsx'
import { markOnboardingSeen } from './ui/onboarding.ts'
import { createQuest, type AreaRef, type QuestState } from './quest/quest.ts'
import { questGoalSteps } from './quest/goal.ts'
import type { ReroutePatch } from './quest/reroute.ts'
import { audioEngine } from './audio/engine.ts'
import { MapView } from './ui/MapView.tsx'
import { QuestScreen } from './ui/QuestScreen.tsx'
import { TabBar } from './ui/TabBar.tsx'
import { Sheet } from './ui/Sheet.tsx'
import { walkerFor } from './hero/look.ts'
import { useLook } from './hero/useLook.ts'
import { deviceVibrate, installPressFeedback } from './ui/pressFeedback.ts'
import { useQuestRunner } from './ui/useQuestRunner.ts'
import { clampSteps, saveSettings } from './ui/settings.ts'
import { AppHeader } from './ui/AppHeader.tsx'
import { BagContent, type SimOptions } from './ui/BagSheet.tsx'
import { HeroContent } from './ui/HeroSheet.tsx'
import { DestPick } from './ui/DestPick.tsx'
import { MapBanners } from './ui/MapBanners.tsx'
import { PixelSvg } from './ui/PixelIcons.tsx'
import { ghostSprite } from './ghost/art.ts'
import { PlannerPanel } from './ui/PlannerPanel.tsx'
import { SettingsContent } from './ui/SettingsSheet.tsx'
import { UpdateBanner } from './ui/UpdateBanner.tsx'
import { DEMO_QUEST_ID, DEMO_SETTINGS, DEMO_TICK_MS, demoTimeScale, parseDemo } from './demo/script.ts'
import { demoAppState } from './app/appState.ts'
import { useDemoRun } from './app/useDemoRun.ts'
import { useOnline } from './app/useOnline.ts'
import { useAppState } from './app/useAppState.ts'
import { useArea } from './app/useArea.ts'
import { useNumberFields } from './app/useNumberFields.ts'
import { usePlanner } from './app/usePlanner.ts'
import { useToday } from './app/useToday.ts'
import { useSights } from './sights/useSights.ts'

type Reroute = (q: QuestState) => Promise<ReroutePatch | undefined>

/** Screen layout and wiring. State lives in `app/` (reducer and hooks); the pieces on screen are in `ui/`. */
export default function App() {
  const { t, locale } = useI18n()
  // `?demo=1` plays a whole quest by itself (for recording); read once per visit.
  const [demo] = useState(() => typeof location !== 'undefined' && parseDemo(location.search) !== undefined)
  const walkerArt = walkerFor(useLook()).down[0]!
  const { state, dispatch, latest } = useAppState(demo ? () => demoAppState(DEMO_SETTINGS) : undefined)
  const { settings } = state
  const today = useToday()
  const online = useOnline()
  const [sim, setSim] = useState<SimOptions>({ simulate: false, speed: 20, noise: true })
  const mapWrap = useRef<HTMLElement>(null)

  const getSettings = useCallback(() => latest.current.settings, [latest])
  const fields = useNumberFields({ settings, latest: getSettings, dispatch })
  const { commitStepsField, commitStrideField } = fields
  const commitFields = useCallback(() => ({ targetSteps: commitStepsField(), strideM: commitStrideField() }), [commitStepsField, commitStrideField])

  // The planner and the area loader need each other's output (the world; the quest runner), so
  // the runner is created first and handed the reroute function through a ref-stable wrapper.
  const rerouteRef = useRef<Reroute>(async () => undefined)
  const reroute = useCallback<Reroute>((q) => rerouteRef.current(q), [])
  const runner = useQuestRunner(reroute, { persist: !demo })
  const questActive = !!runner.quest
  const keep = runner.quest?.route.points ?? (state.result?.ok ? state.result.route.points : undefined)
  const { world, live, ensureWalk, locateMe, backToDemo, retryBoot, onViewBox, load, lod, roam } = useArea({ state, latest, dispatch, beginQuest: runner.begin, questActive, keep, online, demo, hero: runner.quest?.player ?? state.start })
  const planner = usePlanner({
    world,
    ensureWalk: demo ? undefined : ensureWalk,
    latest,
    dispatch,
    commitFields,
    // The demo always plans the dusk-to-night walk, whatever the real time.
    night: demo ? true : undefined,
    // On phones the panel sits under the map: bring the map back into view.
    onPlanned: () => {
      const map = mapWrap.current
      if (map && map.getBoundingClientRect().bottom < 120) map.scrollIntoView({ behavior: 'smooth', block: 'start' })
    },
  })
  useEffect(() => {
    rerouteRef.current = planner.reroute
  })

  useEffect(() => {
    if (!demo) saveSettings(settings)
  }, [settings, demo])
  useEffect(() => {
    if (!demo) saveAvoid([...state.avoid])
  }, [state.avoid, demo])

  // Planning screen: calm music at a steady tempo, starting on the first tap (autoplay rules).
  useEffect(() => {
    if (questActive) return
    const audio = audioEngine()
    audio.armUnlock()
    audio.playMenuMusic()
  }, [questActive])

  // Every press clicks on the effects channel (volume and mute apply) and buzzes a little on Android.
  useEffect(
    () =>
      installPressFeedback(document, {
        playClick: () => audioEngine().playSfx('click'),
        vibrate: deviceVibrate(),
        userAgent: navigator.userAgent,
      }),
    [],
  )

  const streets = useMemo(() => (world ? streetNames(world.data) : []), [world])
  const avoidedLines = useMemo(() => (world ? avoidedPolylines(world.data, state.avoid) : []), [world, state.avoid])

  const snapAnswer = lod.snapAnswer
  /** A tap or a long-press in A → B drops the pending pin on the street under it (routing requirement 18.2). Nothing is the finish until "Go here". */
  const dropPin = useCallback(
    (p: LatLon, zoom: number) => {
      // The start is where the player is (routing requirement 17): the map only ever sets the A → B finish. Loop ignores it.
      const s = latest.current
      if (s.settings.mode !== 'oneway' || s.pickingAvoid) return
      // The pin snaps to the street under the tap, at any zoom (map-rendering requirement 25.7).
      const hit = snapAnswer(p, zoom, world?.grid.metresPerTile ?? 5)
      if (hit.state === 'street') return dispatch({ type: 'destPin', p: hit.snap.point, street: { name: hit.snap.name } })
      // Every tile in reach is loaded and none holds a walkable street: say so now, not after planning (requirement 26.8).
      if (hit.state === 'none') return dispatch({ type: 'destPin', p, street: { none: true } })
      dispatch({ type: 'destPin', p })
    },
    [latest, dispatch, world, snapAnswer],
  )
  const onTap = useCallback(
    (p: LatLon, zoom: number) => {
      if (latest.current.pickingAvoid) return dispatch({ type: 'pickStreet', name: world ? nearestStreet(world.data, p) : undefined })
      dropPin(p, zoom)
    },
    [latest, dispatch, world, dropPin],
  )
  const onLocate = useCallback(() => void locateMe(), [locateMe])

  const { result, start, end } = state
  const shown = result?.ok ? result.route : result?.closest
  const pendingPin = settings.mode === 'oneway' ? state.pin?.p : undefined
  const markers = useMemo(() => ({ start, end: settings.mode === 'oneway' ? end : undefined, pending: pendingPin }), [start, end, settings.mode, pendingPin])
  const focus = useMemo<LatLon[]>(() => {
    if (shown) return shown.points
    return settings.mode === 'oneway' && end ? [start, end] : [start]
  }, [shown, start, end, settings.mode])
  const planSights = useSights(world?.data.sights, shown?.points, undefined, world?.data.grounds)
  const questSights = useSights(world?.data.sights, runner.quest?.route.points, runner.quest?.id, world?.data.grounds)
  const focusKey = shown ? `route:${shown.nodes.length}:${shown.distanceM}` : `pts:${settings.mode}:${end ? 'e' : ''}:${world ? 'w' : ''}`

  const finishNote = settings.mode === 'oneway' && state.finishNote && end && state.finishNote.at.lat === end.lat && state.finishNote.at.lon === end.lon ? state.finishNote : undefined
  const loading = live.status.state === 'loading' ? { done: live.status.done, total: live.status.total } : undefined
  const locating = state.locate.state === 'locating' || state.locate.state === 'loadingArea'

  // Leaving a quest: the session adds the real steps still unpaid to today's total (the rest was added as they were walked).
  const beginning = useRef(false)
  const endQuest = () => {
    runner.end()
    beginning.current = false
    today.refresh()
  }

  const startQuest = () => {
    const demoRun = demo && latest.current.result?.ok ? latest.current.result.route : undefined
    const s = latest.current
    if (!s.result?.ok || beginning.current) return
    beginning.current = true
    const area: AreaRef = s.isDemo || !s.liveBox ? { kind: 'demo' } : { kind: 'live', bbox: s.liveBox }
    const r = s.result.route
    dispatch({ type: 'questStarted' })
    runner.begin(
      createQuest(
        { mode: r.mode, points: r.points, distanceM: r.distanceM, steps: r.steps, targetSteps: questGoalSteps(r), checkpoints: r.checkpoints },
        { strideM: s.settings.strideM, area, id: demoRun ? DEMO_QUEST_ID : undefined, simulated: demo || sim.simulate, now: Date.now(), sim: demoRun ? { timeScale: demoTimeScale(demoRun.distanceM), noiseM: 0, tickMs: DEMO_TICK_MS } : sim.simulate ? { timeScale: sim.speed, noiseM: sim.noise ? 5 : 0 } : undefined },
      ),
      false,
      // The demo starts without a tap: sound waits for the first one (autoplay rules).
      !demo,
    )
  }

  const searchBias = useCallback(() => latest.current.start, [latest])
  const search = useDestinationSearch({ bias: searchBias, locale, online })
  /** A chosen suggestion is the finish, exactly as a map tap would set it, and the plan starts at once (routing requirement 17.8). */
  const onChoose = (sg: Suggestion) => {
    dispatch({ type: 'finish', p: { lat: sg.lat, lon: sg.lon }, street: { name: sg.label } })
    planner.plan(false)
  }
  /** "Go here": the pending pin becomes the finish, as a chosen result does, and the plan starts at once (routing requirement 18.4). */
  const onConfirmPin = useCallback(() => {
    if (!latest.current.pin || latest.current.pin.street?.none) return
    dispatch({ type: 'destConfirm' })
    planner.plan(false)
  }, [latest, dispatch, planner])
  const onCancelDest = useCallback(() => dispatch({ type: 'destCancel' }), [dispatch])

  // "Use N steps": the goal changes, then the plan runs again once the new goal is in the fields (planning earlier would read the old text).
  const useStepsPending = useRef<number>(undefined)
  const onUseSteps = (steps: number) => {
    const n = clampSteps(steps)
    useStepsPending.current = n
    fields.setSteps(n)
    // Nothing changes when the goal is already n: the effect would never see a new render.
    if (settings.targetSteps === n && fields.stepsText === String(n)) {
      useStepsPending.current = undefined
      planner.plan(false)
    }
  }
  useEffect(() => {
    const n = useStepsPending.current
    if (n === undefined || settings.targetSteps !== n || fields.stepsText !== String(n)) return
    useStepsPending.current = undefined
    planner.plan(false)
  })

  useDemoRun({ demo, world, result: state.result, plan: planner.plan, start: startQuest, questActive })

  if (runner.quest && world) {
    return (
      <QuestScreen
        key={runner.quest.id}
        map={world.live ?? world.grid}
        onViewBox={onViewBox}
        lod={lod.layer}
        roam={roam}
        load={load}
        quest={runner.quest}
        sights={questSights}
        pickup={runner.pickup}
        error={runner.error}
        wakeActive={runner.wakeActive}
        resumed={state.resumed}
        walker={walkerArt}
        onEnd={endQuest}
        onUseSim={() => runner.switchToSimulation(sim.speed)}
        onSimSpeed={
          demo
            ? undefined
            : (speed) => {
                runner.setSimSpeed(speed)
                setSim((s) => ({ ...s, speed }))
              }
        }
        demo={demo}
      />
    )
  }

  const { tab } = state
  const plannerFolded = !!result?.ok && !state.plannerOpen

  return (
    <>
      <div className={`app tab-${tab}`} inert={state.intro}>
        <AppHeader walker={walkerArt} todaySteps={today.steps} />
        {!online && (
          <p className="net-banner" role="status" data-testid="offline">
            {t('net.offline')}
          </p>
        )}
        <UpdateBanner />

        <main className="layout">
          <section className="map-wrap" ref={mapWrap}>
            {world ? (
              <MapView
                map={world.live ?? world.grid}
                onViewBox={onViewBox}
                load={load}
                route={shown}
                markers={markers}
                focus={focus}
                focusKey={focusKey}
                onTap={onTap}
                onLongPress={dropPin}
                longPress={settings.mode === 'oneway' && !state.pickingAvoid}
                lod={lod.layer}
                roam={roam}
                home={start}
                avoided={avoidedLines}
                sights={planSights}
                onLocate={onLocate}
                locating={locating}
              />
            ) : state.mapStatus === 'failed' ? (
              <div className="map map-loading map-error" data-testid="map-error">
                <PixelSvg art={ghostSprite('boo')} size={32} />
                <p role="alert">{t('map.error')}</p>
                <button type="button" className="pix-btn" data-testid="map-retry" onClick={() => void retryBoot()}>
                  {t('map.retry')}
                </button>
              </div>
            ) : (
              <div className="map map-loading" role="status">
                {t('map.loading')}
              </div>
            )}
            {state.resumeFailed && (
              <div className="map-banner top" role="status" data-testid="resume-failed">
                <span>{t('quest.resumeFailed')}</span>
              </div>
            )}
            <MapBanners
              picking={state.pickingAvoid}
              noStreet={state.pickNote?.ok === false}
              loading={loading}
              finish={finishNote}
              finishM={finishNote && end ? haversine(start, end) : undefined}
              askHere={state.askHere}
              destActive={state.pickingDest || !!state.pin}
              onCancelPick={() => dispatch({ type: 'pickCancel' })}
              onLocate={onLocate}
              onDismissAsk={() => dispatch({ type: 'askHere', on: false })}
            />
            <DestPick
              picking={state.pickingDest}
              pin={state.pin}
              pinM={state.pin ? haversine(start, state.pin.p) : undefined}
              onConfirm={onConfirmPin}
              onCancel={onCancelDest}
            />
          </section>

          {/* Map tab: the planner, framed above the tab bar. */}
          <Sheet tab="map" active={tab === 'map'} className={state.pickingDest ? 'planner collapsed' : 'planner'} keepSpace>
            <PlannerPanel
              settings={settings}
              finish={end}
              search={search}
              onChoose={onChoose}
              onPickMap={() => dispatch({ type: 'destPickMode', on: true })}
              onDemo={state.isDemo ? undefined : () => void backToDemo()}
              hasEnd={!!end}
              result={result}
              planning={state.plan.status === 'running'}
              planFailed={state.plan.status === 'failed'}
              planError={state.plan.error}
              planPhase={state.plan.phase}
              planProgress={state.plan.progress}
              planToken={state.plan.token}
              onRetryArea={onLocate}
              onUseSteps={onUseSteps}
              folded={plannerFolded}
              locate={state.locate}
              simulate={sim.simulate}
              mapReady={!!world}
              fields={fields}
              onMode={(mode) => dispatch({ type: 'mode', mode })}
              onToggle={() => dispatch({ type: 'togglePlanner' })}
              onPlan={planner.plan}
              onStart={startQuest}
            />
          </Sheet>

          {/* Bag: the quest log and the route kit (start point, streets to avoid). */}
          <Sheet tab="bag" active={tab === 'bag'}>
            <BagContent
              result={result}
              safePlan={state.safePlan}
              usingNormal={state.usingNormal}
              sim={sim}
              mode={settings.mode}
              start={start}
              end={end}
              isDemo={state.isDemo}
              locate={state.locate}
              avoid={state.avoid}
              streets={streets}
              picking={state.pickingAvoid}
              pickNote={state.pickNote}
              onUseSteps={onUseSteps}
              onUseNormal={() => dispatch({ type: 'useNormal' })}
              onSim={(patch) => setSim((s) => ({ ...s, ...patch }))}
              onLocate={onLocate}
              onResetPoints={() => dispatch({ type: 'resetPoints' })}
              onAvoid={(name) => dispatch({ type: 'avoid', list: addAvoid(latest.current.avoid, name) })}
              onUnavoid={(name) => dispatch({ type: 'avoid', list: removeAvoid(latest.current.avoid, name) })}
              onPick={(on) => dispatch({ type: 'pickMode', on })}
            />
          </Sheet>

          {/* Hero: the walker, today's steps and the stride. */}
          <Sheet tab="hero" active={tab === 'hero'}>
            <HeroContent art={walkerArt} todaySteps={today.steps} targetSteps={settings.targetSteps} strideM={settings.strideM} fields={fields} />
          </Sheet>

          {/* Settings: sound, language, map data and help. */}
          <Sheet tab="settings" active={tab === 'settings'}>
            <SettingsContent
              start={start}
              now={today.now}
              isDemo={state.isDemo}
              liveStatus={live.status}
              onBackToDemo={() => void backToDemo()}
              onShowIntro={() => dispatch({ type: 'intro', open: true })}
            />
          </Sheet>
        </main>

        <TabBar tab={tab} onTab={(next) => dispatch({ type: 'tab', tab: next })} />
      </div>
      {state.intro && (
        <Onboarding
          onClose={() => {
            markOnboardingSeen()
            dispatch({ type: 'intro', open: false })
          }}
        />
      )}
    </>
  )
}
