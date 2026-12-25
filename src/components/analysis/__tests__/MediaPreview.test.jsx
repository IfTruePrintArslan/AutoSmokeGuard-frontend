import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import MediaPreview from '../MediaPreview'

const video = { media_type: 'video', filename: 'clip.mp4', url: '/media/clip.mp4' }
const fallback = /preview not available.*analysis continues/i

describe('MediaPreview', () => {
  it('says so when the browser cannot play the video', () => {
    const { container } = render(<MediaPreview media={video} />)
    fireEvent.error(container.querySelector('video'))
    expect(screen.getByText(fallback)).toBeInTheDocument()
    expect(container.querySelector('video')).toBeNull()
  })

  it('says so when the file loads but has no decodable picture', () => {
    const { container } = render(<MediaPreview media={video} />)
    // jsdom reports videoWidth 0, which is what an unsupported codec gives.
    fireEvent.loadedMetadata(container.querySelector('video'))
    expect(screen.getByText(fallback)).toBeInTheDocument()
  })

  it('says so when an image cannot be loaded', () => {
    render(<MediaPreview media={{ media_type: 'image', filename: 'a.jpg', url: '/media/a.jpg' }} />)
    fireEvent.error(screen.getByRole('img'))
    expect(screen.getByText(fallback)).toBeInTheDocument()
  })

  it('tries again when the media URL changes', () => {
    const { container, rerender } = render(<MediaPreview media={video} />)
    fireEvent.error(container.querySelector('video'))
    rerender(<MediaPreview media={{ ...video, url: '/media/other.mp4' }} />)
    expect(container.querySelector('video')).not.toBeNull()
  })
})
