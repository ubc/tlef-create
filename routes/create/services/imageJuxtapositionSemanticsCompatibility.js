const library = 'H5P.ImageJuxtaposition 1.5';

/** Validation-only compatibility for the invisible None widget in 1.5.4.
 * The official widget never stores its required-looking Dummy field. This
 * local map clone allows JSON absence without changing source/native params,
 * installed semantics, or validation of a populated value. */
export function imageJuxtapositionValidationLibraries(parameters, libraries) {
  const entry = libraries?.get(library), descriptor = entry?.descriptor;
  if (!entry || descriptor?.machineName !== 'H5P.ImageJuxtaposition'
    || descriptor.majorVersion !== 1 || descriptor.minorVersion !== 5 || descriptor.patchVersion !== 4
    || Object.hasOwn(parameters?.a11y || {}, 'Dummy') || !Array.isArray(entry.semantics)) return libraries;
  const a11y = entry.semantics.find(field => field.name === 'a11y' && field.type === 'group');
  const dummy = a11y?.fields?.find(field => field.name === 'Dummy');
  if (dummy?.type !== 'text' || dummy.widget !== 'none' || dummy.optional === true) return libraries;
  const local = new Map(libraries);
  local.set(library, { ...entry, semantics: entry.semantics.map(field => field === a11y
    ? { ...field, fields: field.fields.map(child => child === dummy ? { ...child, optional: true } : child) } : field) });
  return local;
}
