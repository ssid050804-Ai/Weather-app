import type {Location} from './weather';
import {savePreference} from './worlds';

// Persist first: a storage failure must not make a place disappear temporarily
// and then reappear on the next refresh.
export function removeSavedLocation(saved:readonly Location[],target:Location):Location[]|null {
  const next=saved.filter(place=>place.latitude!==target.latitude||place.longitude!==target.longitude);
  return savePreference('weather-cities',next)?next:null;
}
