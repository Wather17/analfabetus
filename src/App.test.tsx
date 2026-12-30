import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import App from './App'

describe('App', () => {
  it('shows the study shell and navigates between sections without reloading', async () => {
    render(<App />)
    expect(
      await screen.findByRole('heading', {
        name: 'Nenhuma trilha publicada ainda',
      }),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Revisão SRS' }))
    expect(
      screen.getByRole('heading', { name: 'Revisão SRS' }),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Configurações' }))
    expect(
      screen.getByRole('heading', { name: 'Configurações' }),
    ).toBeInTheDocument()
  })
})
