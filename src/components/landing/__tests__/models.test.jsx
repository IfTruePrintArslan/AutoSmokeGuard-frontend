import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import Models from '../Models'
import { count, PHOTO_TEST, TOTALS } from '../trainingNumbers'

const NAMES = [
  'YOLO11s', 'YOLO26-L', 'DINOv3 ViT-S/16', 'Smoke map', 'Motion reader', 'YOLOv9-tiny plate detector', 'CCT-S v2',
]

describe('the models on the landing page', () => {
  const rows = () => within(screen.getByRole('list')).getAllByRole('listitem')
  const named = (items) => items.map((li) => li.querySelector('b').textContent)

  it('names all seven, in working order', () => {
    render(<Models />)
    expect(named(rows())).toEqual(NAMES)
  })

  it('says why each one was chosen, in the open', () => {
    render(<Models />)
    rows().forEach((li) => expect(within(li).getByText('Why:').parentElement).toHaveTextContent(/Why: \S.{30,}\./))
  })

  it('marks exactly the two we trained, in words', () => {
    render(<Models />)
    expect(named(rows().filter((li) => within(li).queryByText('Trained by us')))).toEqual(['Smoke map', 'Motion reader'])
  })

  it('marks the steps that are for videos', () => {
    render(<Models />)
    expect(named(rows().filter((li) => within(li).queryByText('For videos')))).toEqual(['YOLO26-L', 'Motion reader'])
  })

  it('takes the training numbers from the one source', () => {
    render(<Models />)
    const [, , , map, motion] = rows()
    expect(map).toHaveTextContent(`Trained on ${count(TOTALS.pictures)} pictures.`)
    expect(motion).toHaveTextContent(`Trained on ${count(TOTALS.videos)} videos.`)
  })

  it('works the photo test share out from the two counts', () => {
    expect(PHOTO_TEST).toEqual({ found: 338, smoky: 359, foundShare: 94 })
    render(<Models />)
    expect(rows()[3]).toHaveTextContent('found the smoke in 94% of our smoky test photos, 338 of 359.')
  })
})
