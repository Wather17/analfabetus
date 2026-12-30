import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import App from './App'

describe('App', () => {
  it('shows the study shell and navigates between sections without reloading', async () => {
    render(<App />)
    expect(
      await screen.findByRole('heading', {
        name: 'Avance com confiança',
      }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Ortografia e acentuação' }),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Revisão SRS' }))
    expect(
      await screen.findByRole('heading', { name: 'Tudo em dia!' }),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Caderno de Erros' }))
    expect(
      await screen.findByRole('heading', { name: 'Caderno de Erros' }),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Configurações' }))
    expect(
      screen.getByRole('heading', { name: 'Configurações' }),
    ).toBeInTheDocument()
  })
})
