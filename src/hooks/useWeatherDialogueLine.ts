import { useMemo } from 'react';
import type { StoryDialogue, WeatherState } from '../types/game';

/**
 * 依目前天氣回傳劇情台詞：有該天氣專屬台詞就用它，否則退回預設台詞。
 * 天氣一變就重新計算，顯示中的台詞會即時換句話（例如下雨時換成雨天版本）。
 */
export function useWeatherDialogueLine(
  dialogue: StoryDialogue | null,
  weather: WeatherState
): string | null {
  return useMemo(() => {
    if (!dialogue) return null;
    return dialogue.weatherLines?.[weather] ?? dialogue.line;
  }, [dialogue, weather]);
}
