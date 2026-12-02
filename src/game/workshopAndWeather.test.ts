import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createSkyFrame,
  sampleSky,
  WEATHER_LABEL,
  WeatherDirector,
} from './skyCycle.ts';
import {
  computeUpgradedSpecs,
  getBaseSpecsForKind,
  getUpgradeCost,
  interpolateRoadSurface,
  interpolateWeatherDrivingPhysics,
  PAINT_OPTIONS,
  RIM_COLOR_OPTIONS,
  RIM_STYLE_OPTIONS,
  WORKSHOP_MAX_UPGRADE_LEVEL,
} from './workshopAndWeather.ts';

describe('Dynamic Weather Logic (晴朗 / 多雲時陰 / 雷陣雨 / 霧霾)', () => {
  it('supports all four weather states with Traditional Chinese labels and smooth wetness ramping', () => {
    assert.equal(WEATHER_LABEL.clear, '晴朗');
    assert.equal(WEATHER_LABEL.overcast, '多雲時陰');
    assert.equal(WEATHER_LABEL.thunderstorm, '雷陣雨');
    assert.equal(WEATHER_LABEL.haze, '霧霾');

    const director = new WeatherDirector();
    assert.equal(director.state, 'clear');

    director.force('thunderstorm');
    for (let i = 0; i < 40; i++) director.update(0.25);
    assert.ok(director.levels.wetness > 0.85, `expected soaked road wetness, got ${director.levels.wetness}`);
    assert.ok(director.levels.rain > 0.85 && director.levels.storm > 0.85);

    director.force('haze');
    for (let i = 0; i < 40; i++) director.update(0.25);
    assert.ok(director.levels.haze > 0.85);
    assert.ok(director.levels.wetness < 0.25);

    director.force('overcast');
    for (let i = 0; i < 40; i++) director.update(0.25);
    assert.ok(director.levels.cloud > 0.75);
  });

  it('increases fog density in haze and softens sunlight in overcast & thunderstorm', () => {
    const clearFrame = createSkyFrame();
    const overcastFrame = createSkyFrame();
    const stormFrame = createSkyFrame();
    const hazeFrame = createSkyFrame();

    sampleSky(clearFrame, 12.5, { cloud: 0, rain: 0, storm: 0, haze: 0, wetness: 0 }, 0);
    sampleSky(overcastFrame, 12.5, { cloud: 0.85, rain: 0, storm: 0, haze: 0.15, wetness: 0.14 }, 0);
    sampleSky(stormFrame, 12.5, { cloud: 1, rain: 1, storm: 1, haze: 0.18, wetness: 1 }, 0);
    sampleSky(hazeFrame, 12.5, { cloud: 0.35, rain: 0, storm: 0, haze: 1, wetness: 0.04 }, 0);

    assert.ok(overcastFrame.sunIntensity < clearFrame.sunIntensity);
    assert.ok(stormFrame.sunIntensity < overcastFrame.sunIntensity);
    assert.ok(hazeFrame.fogDensity > clearFrame.fogDensity * 3.0);
  });

  it('adjusts road surface reflection parameters and tire grip dynamically for wet vs dry roads', () => {
    const dryRoad = interpolateRoadSurface(0, false);
    const wetRoad = interpolateRoadSurface(1, false);
    assert.ok(wetRoad.roughness < dryRoad.roughness - 0.5, 'wet road must be significantly glossier');
    assert.ok(wetRoad.clearcoat > dryRoad.clearcoat + 0.7, 'wet road must gain reflective clearcoat');
    assert.ok(wetRoad.envMapIntensity > dryRoad.envMapIntensity + 0.9);
    assert.ok(wetRoad.metalness > dryRoad.metalness);

    const clearPhys = interpolateWeatherDrivingPhysics('clear', 0);
    const overcastPhys = interpolateWeatherDrivingPhysics('overcast', 0.14);
    const hazePhys = interpolateWeatherDrivingPhysics('haze', 0.04);
    const stormPhys = interpolateWeatherDrivingPhysics('thunderstorm', 1.0);

    assert.equal(clearPhys.tireGrip, 1.0);
    assert.ok(overcastPhys.tireGrip < clearPhys.tireGrip);
    assert.ok(hazePhys.tireGrip < overcastPhys.tireGrip);
    assert.ok(stormPhys.tireGrip < 0.7, `expected slippery storm grip <0.7, got ${stormPhys.tireGrip}`);
    assert.ok(stormPhys.brakeFactor < clearPhys.brakeFactor);
    assert.ok(stormPhys.accelTraction < clearPhys.accelTraction);
    assert.ok(stormPhys.lateralRecovery < clearPhys.lateralRecovery);
  });
});

describe('Vehicle Modification Workshop (車輛改裝工作坊)', () => {
  it('provides rich exterior paints, 4 distinct rim styles, and 5 rim colors with valid positive costs', () => {
    assert.ok(PAINT_OPTIONS.length >= 8);
    assert.equal(RIM_STYLE_OPTIONS.length, 4);
    assert.ok(RIM_COLOR_OPTIONS.length >= 4);
    for (const p of PAINT_OPTIONS) assert.ok(p.cost > 0);
    for (const r of RIM_STYLE_OPTIONS) assert.ok(r.cost > 0);
    for (const c of RIM_COLOR_OPTIONS) assert.ok(c.cost > 0);
  });

  it('monotonically increases acceleration, top speed, and upgrade cost up to Level 5', () => {
    const base = getBaseSpecsForKind('sports');
    let prevAccel = base.accel;
    let prevMaxSpeed = base.maxSpeed;
    let prevCost = 0;

    for (let lvl = 0; lvl < WORKSHOP_MAX_UPGRADE_LEVEL; lvl++) {
      const aCost = getUpgradeCost('accel', lvl);
      const sCost = getUpgradeCost('topSpeed', lvl);
      assert.ok(aCost !== null && aCost > prevCost);
      assert.ok(sCost !== null && sCost > 0);
      prevCost = aCost;

      const upgraded = computeUpgradedSpecs('sports', lvl + 1, lvl + 1);
      assert.ok(upgraded.accel > prevAccel, `level ${lvl + 1} accel must strictly increase`);
      assert.ok(upgraded.maxSpeed > prevMaxSpeed, `level ${lvl + 1} maxSpeed must strictly increase`);
      prevAccel = upgraded.accel;
      prevMaxSpeed = upgraded.maxSpeed;
    }

    assert.equal(getUpgradeCost('accel', WORKSHOP_MAX_UPGRADE_LEVEL), null);
    assert.equal(getUpgradeCost('topSpeed', WORKSHOP_MAX_UPGRADE_LEVEL), null);
  });
});
