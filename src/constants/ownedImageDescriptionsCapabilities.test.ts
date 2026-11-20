import { describe, expect, it } from 'vitest';
import { QUESTION_TYPES, QUESTION_TYPES_BY_APPROACH, QUESTION_TYPES_BY_TARGET, type TargetFormat } from './questionTypeCapabilities';
import { isOwnedMediaActivityType, isUngradedOwnedMediaActivityType, ownedMediaTemplatePlanError, ownedMediaTypeForLibrary } from './ownedMediaActivityTypes';

describe.each([
  ['collage', 'Collage', 'H5P.Collage 0.3', 'H5P.Collage 0.4'],
  ['image-slider', 'Image Slider', 'H5P.ImageSlider 1.1', 'H5P.ImageSlider 1.2']
] as const)('%s existing-image descriptions capability', (type, label, library, unsupported) => {
  it('offers the four approved containers while keeping Question Set excluded', () => {
    expect(QUESTION_TYPES.find(item => item.value === type)?.label).toBe(label);
    for (const format of ['column', 'interactive-book', 'standalone', 'mixed-activity'] as TargetFormat[]) expect(QUESTION_TYPES_BY_TARGET[format]).toContain(type);
    expect(QUESTION_TYPES_BY_TARGET['question-set']).not.toContain(type);
  });
  it('is a template-required ungraded SUPPORT resource rather than a written answer', () => {
    expect(QUESTION_TYPES_BY_APPROACH.support).toContain(type);
    expect(QUESTION_TYPES_BY_APPROACH.assess).not.toContain(type);
    expect(QUESTION_TYPES_BY_APPROACH.gamify).not.toContain(type);
    expect(isOwnedMediaActivityType(type)).toBe(true);
    expect(isUngradedOwnedMediaActivityType(type)).toBe(true);
    expect(ownedMediaTemplatePlanError([{ type }])).toContain(`saved ${label}`);
    expect(ownedMediaTemplatePlanError([{ type, nativeTemplateVersionId: 'a'.repeat(24) }])).toBeNull();
  });
  it('does not reinterpret a different library minor or a patch-shaped identifier', () => {
    expect(ownedMediaTypeForLibrary(library)).toBe(type);
    expect(ownedMediaTypeForLibrary(unsupported)).toBeNull();
    expect(ownedMediaTypeForLibrary(`${library}.999`)).toBeNull();
  });
});
