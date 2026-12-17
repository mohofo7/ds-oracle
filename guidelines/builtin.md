# Built-in UX rules

Short, general rules that apply to any screen. Each section is one rule: `## <id>: <title>`.

## ux-one-primary: One primary action per area
Give each form, dialog or card a single primary button. Make other actions secondary or ghost so the main path is obvious.
Source: Nielsen, aesthetic and minimalist design.

## ux-confirm-destructive: Confirm destructive actions
Ask for confirmation before deleting, discarding or overwriting data. Use a dialog that names what will be lost and a button that repeats the action ("Delete project"), not "OK".
Source: Nielsen, error prevention.

## ux-placeholder-label: Placeholders are not labels
Give every input a visible label. Use placeholder text only for an example of the format, because it disappears when the user types.
Source: form guidance (GOV.UK, Carbon, Primer all label every field).

## ux-empty-state: Design the empty state
When a list or table has no data, say why and what to do next, with one action to add the first item. Never show a blank area.
Source: Nielsen, help users recognize and recover; empty state patterns.

## ux-error-state: Show errors where they happen
Say what went wrong and how to fix it, next to the field or area that failed, in plain words. Do not rely on color alone.
Source: Nielsen, help users recognize, diagnose and recover from errors.

## ux-button-verb: Name buttons with a verb
Label buttons with the action they perform: "Save changes", "Send invite". Avoid "Submit", "OK" and "Click here".
Source: Nielsen, match between system and the real world; button label guidance.

## ux-label-above-input: Put labels above inputs
Place the label above its field, left aligned, so it is read first and works on narrow screens. Put hints between the label and the input.
Source: form layout guidance.

## ux-group-related-fields: Group related fields
Put related fields together under a heading or fieldset (address, payment, contact). Keep each group short and in a logical order.
Source: Gestalt proximity; form guidance.

## ux-visible-status: Show system status
Show progress for anything slower than about a second: a spinner, skeleton or progress bar. Confirm completed actions with a visible message.
Source: Nielsen, visibility of system status.

## ux-consistent-wording: Use consistent wording
Use one term for one thing across the screen. Do not call the same object a "project", "workspace" and "space". Match button text to the heading it acts on.
Source: Nielsen, consistency and standards.

## ux-disable-with-reason: Explain disabled actions
If a control is disabled, show why (hint or tooltip) or leave it enabled and explain on click. A silent disabled button leaves users stuck.
Source: Nielsen, help and documentation.

## ux-undo-over-confirm: Offer undo for reversible actions
For actions that can be reversed (archive, move), apply them at once and offer "Undo" instead of asking first. Keep confirmation for permanent loss.
Source: Nielsen, user control and freedom.

## ux-required-optional: Mark what is optional
Ask only for information you need. Mark the exception: write "(optional)" in the label of optional fields rather than starring required ones.
Source: GOV.UK form guidance.

## ux-heading-hierarchy: Keep a clear heading hierarchy
Use one page title, then section headings in order. Make the visual size follow the level so users can scan the structure.
Source: Nielsen, aesthetic and minimalist design; accessibility.

## ux-inline-validation: Validate at the right moment
Validate when the user leaves a field or submits, not on every keystroke. Keep the entered value and focus the first error on submit.
Source: form guidance.

## ux-loading-skeleton: Keep layout stable while loading
Reserve space with a skeleton or fixed-size placeholder so content does not jump when data arrives.
Source: Nielsen, visibility of system status; loading patterns.

## ux-touch-target: Make targets easy to hit
Give clickable controls a comfortable target (about 44 by 44 px) and space between neighbors, and keep related actions close to the content they affect.
Source: Fitts's law; accessibility.

## ux-plain-language: Write in plain language
Use short sentences and everyday words in labels, messages and help. Front-load the important word. Avoid jargon and internal terms.
Source: Nielsen, match between system and the real world.

## ux-keyboard-focus: Keep everything reachable by keyboard
Every action must work with the keyboard in a logical order, with a visible focus ring. In dialogs, move focus in and back to the trigger on close.
Source: accessibility (WCAG 2.2 focus order and visible focus).

## ux-recognition-over-recall: Show options instead of asking users to remember
Offer choices in a select, radio group or suggestions list rather than a free text field when the valid values are known.
Source: Nielsen, recognition rather than recall.
