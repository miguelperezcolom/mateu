import { describe, expect, it } from 'vitest'
import VectorSource from 'ol/source/Vector'
import Feature from 'ol/Feature'
import Point from 'ol/geom/Point'
import { markerFeatureIds } from './mateu-map'

/**
 * The wire sends `id: null` for a marker without one, and <mateu-map> passed it to feature.setId():
 * OpenLayers' vector source keeps ONE feature per id, so a map of many markers showed a single one.
 * Checked against the real OpenLayers source.
 */
const sourceOf = (ids: unknown[]) => new VectorSource({
    features: ids.map((id, i) => {
        const f = new Feature({ geometry: new Point([i, i]) })
        f.setId(id as never)
        return f
    }),
})

describe('marker feature ids', () => {
    it('null ids: OpenLayers keeps one feature — with markerFeatureIds every marker is kept', () => {
        const markers = [{ id: null }, { id: null }, { id: null }]
        expect(sourceOf(markers.map(m => m.id)).getFeatures()).toHaveLength(1)
        expect(sourceOf(markerFeatureIds(markers)).getFeatures()).toHaveLength(3)
    })

    it("keeps a marker's own id, falls back to its index for a missing, empty or repeated one", () => {
        expect(markerFeatureIds([{ id: 'h1' }, { id: null }, {}, { id: '' }, { id: 'h1' }, { id: 7 }]))
            .toEqual(['h1', 'marker-1', 'marker-2', 'marker-3', 'marker-4', 7])
        // an own id that looks like a fallback one does not collide
        const ids = markerFeatureIds([{ id: 'marker-1' }, { id: null }])
        expect(new Set(ids.map(String)).size).toBe(2)
    })
})
