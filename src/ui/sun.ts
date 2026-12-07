// Solar elevation for the day/night theme, shipped to the browser as source text.
// Kept as a plain ES5 string (no nested functions) so it can be inlined into the page
// script as-is and evaluated in tests with `new Function`.
//
// Low-precision almanac formulas (accurate to well under a degree, i.e. about a minute
// of sunrise/sunset time), from the US Naval Observatory's approximate solar coordinates.
export const SUN_JS = `function solarElevationDeg(ms, lat, lon) {
  var rad = Math.PI / 180;
  var d = ms / 86400000 + 2440587.5 - 2451545.0;
  var g = (357.529 + 0.98560028 * d) * rad;
  var q = 280.459 + 0.98564736 * d;
  var L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
  var e = (23.439 - 0.00000036 * d) * rad;
  var ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  var dec = Math.asin(Math.sin(e) * Math.sin(L));
  var gmst = 280.46061837 + 360.98564736629 * d;
  var ha = (gmst + lon) * rad - ra;
  var phi = lat * rad;
  return Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(ha)) / rad;
}`;

// Sun's upper limb at the horizon, including atmospheric refraction.
export const SUNSET_ELEVATION_DEG = -0.833;
