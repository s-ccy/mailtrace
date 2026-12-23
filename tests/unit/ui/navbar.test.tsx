import { describe, expect, it } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { Navbar } from '../../../src/app/layout/Navbar'

describe('Navbar', () => {
  it('toggles the mobile menu with aria-expanded and closes on Escape returning focus', () => {
    render(
      <MemoryRouter>
        <Navbar />
      </MemoryRouter>,
    )
    const toggle = screen.getByRole('button', { name: 'Menu' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    const menuId = toggle.getAttribute('aria-controls')
    expect(menuId).toBeTruthy()
    expect(document.getElementById(menuId ?? '')).not.toBeNull()

    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Overview' }))

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(document.activeElement).toBe(toggle)
  })

  it('closes the menu after navigating', () => {
    render(
      <MemoryRouter>
        <Navbar />
      </MemoryRouter>,
    )
    const toggle = screen.getByRole('button', { name: 'Menu' })
    fireEvent.click(toggle)
    fireEvent.click(screen.getByRole('link', { name: 'Settings' }))
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
  })

  it('lists every main section including Settings', () => {
    render(
      <MemoryRouter>
        <Navbar />
      </MemoryRouter>,
    )
    for (const name of ['Overview', 'Phishing Analyser', 'Learning Centre', 'SOC Training', 'Help & About', 'Settings']) {
      expect(screen.getByRole('link', { name })).toBeInTheDocument()
    }
  })
})
