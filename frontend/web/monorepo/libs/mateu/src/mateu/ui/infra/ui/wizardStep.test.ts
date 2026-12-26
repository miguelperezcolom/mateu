// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { resetAnnouncer } from '@infra/a11y/announcer.ts'
import { goToStep, wizardStepOf } from './wizardStep'

const bar = (text: string) => ({ children: [{ metadata: { type: 'VerticalLayout' }, children: [{ metadata: { type: 'ProgressBar', text } }] }] })
const drawn = () => new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done))))

describe('the wizard step on screen', () => {
    it('is read from its progress, a bar or bullets, and only in a wizard', () => {
        expect(wizardStepOf(bar('Step 1 of 2 · Who'), { position: 0 })?.key).toBe('Step 1 of 2 · Who')
        const bullets = { children: [{ metadata: { type: 'ProgressSteps', steps: [{ id: 'who', status: 'done' }, { id: 'where', title: 'Where', status: 'current' }] } }] }
        expect(wizardStepOf(bullets, { __step: 2 })).toEqual({ key: 'where', text: 'Where' })
        // a long task's bar moves on its own: it must not take the focus from who is typing
        expect(wizardStepOf(bar('40 %'), { name: 'Ada' })).toBeUndefined()
    })
})

describe('moving to a step', () => {
    beforeEach(() => { document.body.innerHTML = '' })
    afterEach(() => resetAnnouncer())
    const host = (inside: string) => {
        const el = document.createElement('div')
        const root = el.attachShadow({ mode: 'open' })
        root.innerHTML = inside
        document.body.appendChild(el)
        return { root, step: Object.assign(el, { renderRoot: root }) }
    }

    it('takes the focus from the button pressed to the first field that can be filled in', async () => {
        const { root, step } = host('<h2>Sign up</h2><input readonly><input disabled><input id="street"><button id="back">Back</button>')
        ;(root.getElementById('back') as HTMLElement).focus()
        goToStep(step, { key: '2', text: 'Step 2 of 2 · Where' })
        await drawn()
        expect(root.activeElement?.id).toBe('street')
        expect(document.querySelector('[data-mateu-live-region="polite"]')?.textContent).toBe('Step 2 of 2 · Where')
    })

    it('goes to the title of a step with nothing to fill in', async () => {
        const { root, step } = host('<h2>Sign up</h2><p>All set</p>')
        goToStep(step, { key: 'result', text: '' })
        await drawn()
        expect(root.activeElement?.localName).toBe('h2')
    })
})
