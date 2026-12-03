import type { QuestState } from '../quest/quest.ts'
import { DEFAULT_SIM } from '../quest/simulate.ts'
import type { QuestOverlay } from '../render/overlayLayer.ts'

/** The simulated hero's real speed in m/s (walking speed times the time scale); undefined for real GPS. */
export function simMpsOf(quest: Pick<QuestState, 'simulated' | 'sim'>): number | undefined {
  return quest.simulated ? (DEFAULT_SIM.speedKmh / 3.6) * (quest.sim?.timeScale ?? 1) : undefined
}

/** What the quest screen hands the map for the hero and the trail (pure; tests feed it the real quest state). */
export function questOverlay(quest: QuestState): QuestOverlay {
  return {
    player: quest.player,
    accuracyM: quest.simulated ? undefined : quest.accuracy,
    collected: quest.collected,
    alongM: quest.alongM,
    walkedBefore: quest.walkedBefore,
    simMps: simMpsOf(quest),
    offRoute: quest.offRoute,
  }
}
