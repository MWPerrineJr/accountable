import { render, screen } from '@testing-library/react'
import { describe, expect, test } from 'vitest'
import { PageHeader, Panel } from './PageHeader'

describe('PageHeader', () => {
  test('title, subtitle and actions', () => {
    render(
      <PageHeader title="Deals" subtitle="Everything in play">
        <button type="button">Add deal</button>
      </PageHeader>,
    )
    expect(screen.getByRole('heading', { level: 1, name: 'Deals' })).toBeInTheDocument()
    expect(screen.getByText('Everything in play')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add deal' })).toBeInTheDocument()
  })

  test('the title alone', () => {
    const { container } = render(<PageHeader title="Pipeline" />)
    expect(screen.getByRole('heading', { name: 'Pipeline' })).toBeInTheDocument()
    expect(container.querySelectorAll('p')).toHaveLength(0)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})

describe('Panel', () => {
  test('title, subtitle, actions and content', () => {
    render(
      <Panel
        title="Timeline"
        subtitle="Newest first"
        actions={<button type="button">More</button>}
        className="extra"
      >
        Body
      </Panel>,
    )
    expect(screen.getByRole('heading', { level: 2, name: 'Timeline' })).toBeInTheDocument()
    expect(screen.getByText('Newest first')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'More' })).toBeInTheDocument()
    expect(screen.getByText('Body').closest('section')).toHaveClass('extra')
  })

  test('actions without a title', () => {
    render(<Panel actions={<button type="button">More</button>}>Body</Panel>)
    expect(screen.queryByRole('heading')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'More' })).toBeInTheDocument()
  })

  test('content alone', () => {
    render(<Panel>Just the body</Panel>)
    expect(screen.getByText('Just the body')).toBeInTheDocument()
    expect(screen.queryByRole('heading')).not.toBeInTheDocument()
  })
})
