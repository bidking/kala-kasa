---
name: "RasaPOS"
description: "A clean, high-contrast restaurant QR ordering and POS ecosystem pairing Deep Navy authority with Warm White surfaces and vibrant Amber accents."
---

## Overview

RasaPOS is a single-outlet restaurant management platform connecting five operational touchpoints—Customer QR Ordering, Waiter/POS Terminal, Public Queue TV, Kitchen Display System (KDS), and Backoffice Management—under one unified visual language. The aesthetic is crisp, modern, and commercial: warm off-white surfaces reduce glare during long shifts, deep navy anchors primary actions and navigation, and amber highlights draw immediate attention to active orders and calls to action.

## Colors

The palette uses **Deep Navy** (`#141B2B`) as the primary structural anchor and **Warm Amber** (`#EA580C` / `#A73A00` for high-contrast text) as the operational accent. Surfaces use a warm-neutral light gray hierarchy (`#F7F9FB` to `#FFFFFF`) so cards and tables separate cleanly without heavy shadows. Status colors (Success Green, Warning Yellow, Error Red, Information Blue) are reserved strictly for order states, payment states, and table availability.

```yaml
colors:
  accent: "#EA580C"
  on-accent: "#212121"
  accent-container: "#FFEDE7"
  on-accent-container: "#5A1C00"
  success: "#15803D"
  on-success: "#FFFFFF"
  success-container: "#DCFCE7"
  on-success-container: "#14532D"
  warning: "#A16207"
  on-warning: "#FFFFFF"
  warning-container: "#FEF9C3"
  on-warning-container: "#713F12"
  info: "#1D4ED8"
  on-info: "#FFFFFF"
  info-container: "#DBEAFE"
  on-info-container: "#1E3A8A"
  light:
    primary: "#141B2B"
    on-primary: "#FFFFFF"
    primary-container: "#293040"
    on-primary-container: "#FFFFFF"
    secondary: "#A73A00"
    on-secondary: "#FFFFFF"
    secondary-container: "#FFDBCE"
    on-secondary-container: "#5A1C00"
    tertiary: "#55442D"
    on-tertiary: "#FFFFFF"
    tertiary-container: "#F9DEBF"
    on-tertiary-container: "#261906"
    error: "#BA1A1A"
    on-error: "#FFFFFF"
    error-container: "#FFDAD6"
    on-error-container: "#93000A"
    background: "#F7F9FB"
    on-background: "#191C1E"
    surface: "#F7F9FB"
    surface-dim: "#D8DADC"
    surface-bright: "#FFFFFF"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#F2F4F6"
    surface-container: "#ECEEF0"
    surface-container-high: "#E6E8EA"
    surface-container-highest: "#E0E3E5"
    on-surface: "#191C1E"
    surface-variant: "#E2E2E9"
    on-surface-variant: "#45464C"
    outline: "#76777D"
    outline-variant: "#C6C6CD"
    inverse-surface: "#141B2B"
    inverse-on-surface: "#F7F9FB"
    inverse-primary: "#C0C6DB"
  dark:
    primary: "#C0C6DB"
    on-primary: "#141B2B"
    primary-container: "#1E293B"
    on-primary-container: "#E2E8F0"
    secondary: "#FFB599"
    on-secondary: "#5A1C00"
    secondary-container: "#7F2B00"
    on-secondary-container: "#FFDBCE"
    tertiary: "#DCC2A4"
    on-tertiary: "#3D2E18"
    tertiary-container: "#55442D"
    on-tertiary-container: "#F9DEBF"
    error: "#FFB4AB"
    on-error: "#690005"
    error-container: "#93000A"
    on-error-container: "#FFDAD6"
    background: "#101415"
    on-background: "#E0E3E5"
    surface: "#101415"
    surface-dim: "#0B0F10"
    surface-bright: "#363A3B"
    surface-container-lowest: "#0B0F10"
    surface-container-low: "#191C1E"
    surface-container: "#1D2022"
    surface-container-high: "#272A2C"
    surface-container-highest: "#323537"
    on-surface: "#E0E3E5"
    surface-variant: "#45464C"
    on-surface-variant: "#C6C6CD"
    outline: "#909097"
    outline-variant: "#45464C"
    inverse-surface: "#E0E3E5"
    inverse-on-surface: "#191C1E"
    inverse-primary: "#141B2B"
```

## Typography

**Plus Jakarta Sans** anchors all headlines, queue numbers, and card titles with geometric clarity. **Instrument Sans** handles body copy, menu descriptions, and form controls for high legibility at small mobile sizes. **Spline Sans Mono** is used for queue codes (`A001`), order IDs, timestamps, and tabular Rupiah pricing (`tabular-nums`).

```yaml
typography:
  display-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 56px
    fontWeight: 800
    lineHeight: 64px
    letterSpacing: -1px
  display-lg-mobile:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 32px
    fontWeight: 800
    lineHeight: 38px
    letterSpacing: -0.5px
  display-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 40px
    fontWeight: 700
    lineHeight: 48px
    letterSpacing: -0.5px
  display-md-mobile:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 36px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 22px
    fontWeight: 700
    lineHeight: 28px
    letterSpacing: -0.15px
  title-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  title-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Instrument Sans"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "Instrument Sans"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Instrument Sans"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 16px
    letterSpacing: 0.1px
  label-lg:
    fontFamily: "Instrument Sans"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0.1px
  label-md:
    fontFamily: "Instrument Sans"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.25px
  label-sm:
    fontFamily: "Instrument Sans"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 14px
    letterSpacing: 0.3px
  mono-lg:
    fontFamily: "Spline Sans Mono"
    fontSize: 18px
    fontWeight: 700
    lineHeight: 24px
    letterSpacing: 0px
  mono-md:
    fontFamily: "Spline Sans Mono"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  mono-sm:
    fontFamily: "Spline Sans Mono"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0px
```

## Layout & Spacing

A strict 4px/8px spatial grid governs all five interfaces. Mobile QR ordering uses a single-column fluid layout with `16px` page gutters. Tablet/Desktop POS, KDS, and Backoffice use multi-column CSS Grid layouts with `24px` gutters and generous internal card padding (`16px`–`24px`). The 16:9 Public TV dashboard uses oversized spatial blocks readable from 4+ meters away.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 48px
  page-margin: 24px
```

## Elevation & Depth

Hierarchy relies on **tonal surface layering** (`surface` `#F7F9FB` → `surface-container-lowest` `#FFFFFF`) paired with crisp `1px` `outline-variant` borders and ultra-soft ambient shadows (`0 2px 8px rgba(20, 27, 43, 0.04)`). Avoid heavy drop shadows, glassmorphism, or decorative gradients.

## Shapes

Cards, order tickets, and modal sheets use **12px–16px** rounded corners (`rounded-md` `12px` for inner cards/inputs, `rounded-lg` `16px` for primary cards/modals). Pills and status badges use `rounded-full`.

```yaml
rounded:
  sm: 8px
  DEFAULT: 12px
  md: 12px
  lg: 16px
  xl: 24px
  full: 9999px
```

## Motion & Micro-interaction

Interactions feel immediate and operational. Button presses and tab switches resolve in `120ms`. Drawers, product detail sheets, and new order highlights enter in `220ms` with smooth deceleration. The Public TV display uses subtle fade/scale transitions for newly called queue numbers without continuous looping motion.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone:** Direct, operational, and hospitable. Customer-facing copy is warm and clear; staff-facing POS/KDS copy is scannable and action-oriented.
- **Formatting:** All Indonesian Rupiah prices use `Rp 35.000` format with `tabular-nums`. Queue numbers use `A001` format. Tables use `Meja 01` format.
- **Do's and Don'ts:**
  - **Do** use clear status badges with both color and text labels (e.g., `Preparing`, `Ready`, `Paid`).
  - **Do** keep card layouts airy with strong typographic hierarchy.
  - **Don't** use unnecessary gradients, neon glows, or overcrowded multi-row tables where cards scan faster.
  - **Don't** show a personal order history dashboard on the Customer QR interface.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Tabs** → `@components/tabs.html` — `tabs-horizontal`, `tabs-with-icon`
