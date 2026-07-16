---
name: card-ui
description: Design and implement effective card-based UI layouts. Covers card anatomy, when to use cards vs lists, responsive patterns, visual best practices, and domain-specific examples (SaaS dashboards, media, e-commerce, ed-tech, real estate, profiles, task managers). Use whenever the user mentions cards, card components, card layouts, card-based design, tile layouts, or wants to display discrete content units grouped into containers — even if they don't explicitly say "card."
argument-hint: "[card type or layout question]"
license: MIT
metadata:
  author: claudekit
  source: https://www.eleken.co/blog-posts/card-ui-examples-and-best-practices-for-product-owners
  version: "1.0.0"
---

# Card UI Design

Design and build effective card-based user interfaces: when to use cards, their anatomy, visual best practices, and domain-specific patterns.

## When to Use This Skill

Use when:
- Designing or implementing card components (product cards, profile cards, dashboard cards, task cards)
- Deciding between card layouts and list/table layouts
- Building responsive card grids for web or mobile
- Creating dashboard widgets or summary tiles
- Structuring discrete content units (articles, courses, products, tasks, profiles)
- Reviewing or improving an existing card-based UI

## What Is a UI Card?

A card is a UI design pattern that groups related information into a flexible-size container visually resembling a playing card. A card contains content and actions united by a **single subject** — one idea, item, or piece of content per card.

Typical card contents:
- Image / visual element (primary attention grabber)
- Title / header
- Description / supporting text
- Subheadings, icons, or metadata
- Call-to-action (CTA) button or link
- Supplemental actions (wishlist, share, overflow menu)

Card-based design is part of the **modular design approach**: cards are independent, rearrangeable, customizable components.

## When Cards Are the Right Choice

**Use cards when:**
- Users are **browsing** rather than searching
- Visual content matters more than title text
- You need a layout that works across screen sizes (cards are highly responsive thanks to their rectangular shape)
- Content units are discrete and self-contained
- You want entry points to deeper pages / detail screens
- Comparison between items is a goal (side-by-side cards)

**Prefer a list / table layout when:**
- The **order** of items matters (lists are more hierarchical)
- Users need to **scan many titles** quickly (lists are more space-efficient)
- Content is **repetitive** and title-driven rather than visual
- Users are **searching** rather than browsing
- You need to fit a large amount of data in limited vertical space

Cards take more space than lists — choose lists when density and ordering beat visual browsing.

## Card Anatomy

A well-structured card divides content into clear sections:

```
┌──────────────────────────────┐
│  [Header]                    │  ← Title + optional icon/image
│                              │
│  [Body]                      │  ← Primary content: text, image, chart
│                              │
│  [Footer]                    │  ← Actions, metadata, CTA
└──────────────────────────────┘
```

- **Header** — the most important piece of info, often a title. Optionally an icon or small image.
- **Body** — primary content (text, images, charts, tables). Use white space to prevent clutter.
- **Footer** — action buttons, links, or supplementary metadata. Keep actions to a minimum.

Not every card needs all three sections — match the structure to the card's purpose.

## How to Create a UI Card (Workflow)

1. **Define purpose and content** — What information will the card display? Is its primary function to summarize, prompt action, or aid navigation?
2. **Set up the container** — fixed or responsive width; fixed or dynamic height; internal padding; light background color (white is typical); subtle shadow or border for depth.
3. **Structure the content** — divide into header / body / footer; establish clear visual hierarchy.
4. **Add the header** (if applicable) — title + optional icon or image.
5. **Design the body** — primary content with readable typography and adequate white space.
6. **Include a footer** (if needed) — action buttons, links, or metadata.
7. **Style interactive elements** — design hover and active states; ensure sufficient contrast for accessibility.
8. **Optimize for states** — empty state, loading state, error state. Cards should look good in all scenarios.
9. **Test responsiveness** — adapt layout, padding, and font sizes across screen sizes.
10. **Apply finishing touches** — fine-tune spacing and alignment; add subtle animations/transitions; ensure consistency with the design system.
11. **Test and iterate** — review the card in context with other UI elements; gather feedback and refine.

## Visual Best Practices

### Images
- Images are the primary attention grabbers in cards — keep a **consistent visual style** across all cards.
- Use **transparent-background** images so they sit cleanly on the card background.
- Provide **high-DPI / high-resolution** images to avoid pixelation, especially on retina displays.

### Shape and edges
- **Round the edges** of cards — it makes them feel more relaxed and visually appealing. (Pinterest pioneered rounded-edge card UI.)
- **Square cards** tend to look better on **mobile**; **rectangular cards** work best for **web** apps.

### Spacing
- Leave enough space **around** cards so users can focus on each unit.
- No spacing at all can also work well for tighter, grid-like aesthetics (e.g. image galleries).
- When working with multiple cards, arrange them thoughtfully to maintain usability and visual consistency.

### Size and emphasis
- Use **adjustable card sizes** to shape the overall look: align cards for uniform focus, or make some cards bigger to draw attention.
- Align cards in a grid, or vary sizes for emphasis.

### Animation and effects
- Use animation sparingly — one animated feature or a video in place of the main image is enough. Too many animated elements look cluttered.
- **Flipping** (borrowed from playing cards) works well, especially on smaller cards.
- **Scrolling** across a set of cards is good; avoid scrolling **within** a single card (content becomes confusing).

### Color, shading, depth
- Without color, shading, or effects, cards can look boring.
- Subtle **gray shading** around a card adds depth (Airbnb does this well).
- Use shadow to separate cards from the background.

### Content density
- **Less is more.** Avoid cluttering cards with too many buttons and content.
- Display only the most useful information; reveal more via drop-down, flip, overflow menu, or navigation to a detail screen.
- A single card should not be overloaded with actions — keep interactions simple and focused.
- When there are multiple actions or limited space, use an **overflow menu** to organize supplemental actions.

## Responsive Patterns

- Cards are highly adaptive because of their rectangular shape — this is their main advantage.
- **Mobile**: fewer columns, prefer square cards.
- **Web**: more columns possible, prefer rectangular cards.
- Adjust padding, font sizes, and layout across breakpoints.
- The entire card can be made clickable (apply a class so clicking anywhere selects it) for smoother UX.

## Domain-Specific Patterns

### SaaS / Dashboards
- Cards display different content types (charts, tables, summaries) so each info type is shown in the most effective format.
- Space between cards helps users focus and not feel overwhelmed by complex dashboard data.
- Cards organize key elements (exams, schedules, grades, tenders, data sources, queries, results) into scannable sections.
- Cards support multiple actions for managing tasks directly from the dashboard.
- Pair with filter UX, accordion UI, list UI, empty-state UX, and drag-and-drop as needed.

### Media platforms
- Cards summarize articles/posts with photos for visual appeal.
- Present multiple cards as a collection for efficient browsing.
- Pair with modal UX (focused actions), slider UI (quick exploration), radio buttons (simple choices), carousel UI (discovery).
- Examples: X/Twitter, Instagram, BBC.

### Entertainment platforms
- Cards contain rich media (video previews, trailers).
- Users swipe through cards to discover content; selecting a card leads to a detail screen.
- Example: Netflix (note its pop-up effects).

### E-commerce / delivery
- Product cards make browsing items easy and user-friendly.
- Action buttons ("Add to Cart", "Buy Now") are arranged in a row at the bottom for alignment and accessibility.
- Supplemental actions (wishlist, share) typically go at the bottom; use overflow menus when space is limited.

### Task / activity managers
- Each card represents one task or habit; users interact with a single card to manage it.
- Common actions: mark complete, edit.
- Pair with toggle UX, checkbox UX, time-picker UX, and popup UI for quick edits without leaving the flow.

### Ed-tech
- Courses, lessons, and teacher profiles become cards.
- Cards are organized into collections; users filter or sort to find relevant content.
- Cards act as entry points to detailed information / learning materials.

### Real estate
- Each listing is a card; users compare cards side-by-side to evaluate options.
- Simplifies browsing and comparison.

### Apps with profiles
- Dating, healthcare, consulting, pet apps — profiles are the main element.
- Animated features make profile cards more engaging.
- Make the entire card clickable for selection; pair with contact forms and calendar UI to move from discovery to interaction.

## Accessibility

- Ensure **sufficient contrast** for text and interactive elements.
- Design clear **hover and active states** so interactive areas are obvious.
- Keep interactive elements adequately sized for touch targets.
- Make the entire card clickable only when there's a single primary action; if multiple actions exist, ensure each is individually targetable (don't nest clickable elements inside a clickable card wrapper without care).

## Common Pitfalls

- **Overloading a card** with too many actions and content — keep it focused.
- **Inconsistent visual style** across cards (mixed image treatments, shadows, radii).
- **Low-resolution images** causing pixelation on high-DPI screens.
- **Scrolling within a single card** — confusing for users; scroll the collection instead.
- **Too many animated elements** — looks cluttered; one is usually enough.
- **Using cards where lists fit better** — when order, density, or title-scanning matters, use a list.
- **Forgetting states** — empty, loading, and error states should be designed, not afterthoughts.

## Reference

- Source article: https://www.eleken.co/blog-posts/card-ui-examples-and-best-practices-for-product-owners
- Material.io card definition (referenced in source)
- Nielsen Norman Group card definition (referenced in source)
