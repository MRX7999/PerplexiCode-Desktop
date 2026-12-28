# UI kit

Import everything from `@/components/ui`. Components follow the three optical layers of
`src/styles/tokens.css`: canvas (window), glass (`pc-glass`, `pc-glass-strong`: floating controls,
popovers, dialogs) and matte (`pc-matte`, `Card`: content). The opal gradient (`variant="primary"`)
is reserved for the single primary action of a view. Never hard-code colours: use the Tailwind
token names (`bg-card`, `text-secondary`, `text-muted`, `border-matte`, `bg-pill`, `rounded-control`...).
All visible strings go through i18n (`@/i18n`).

| Component | Usage |
| --- | --- |
| `Button` | `<Button variant="primary\|secondary\|outline\|ghost\|danger" size="sm\|md\|lg" loading icon={<Plus size={14}/>}>Add</Button>`; `asChild` to style an `<a>`. |
| `IconButton` | `<IconButton label="Toggle sidebar" icon={<PanelLeft size={16}/>} shortcut="mod+b" />` — `label` is the accessible name and the tooltip. `active` for toggles. |
| `Input` | `<Input icon={<Search size={14}/>} trailing={<Kbd keys="mod+k"/>} inputSize="sm" />` |
| `Textarea` | `<Textarea mono rows={6} />` |
| `Select` | `<Select value onValueChange options={[{ value, label, description }]} aria-label="Model" />` |
| `Switch` | `<Switch checked onCheckedChange aria-label="…" size="sm" />` |
| `Checkbox` | `<Checkbox checked onCheckedChange label="Read files" />` |
| `Slider` | `<Slider value min max step onValueChange format={(v) => `${v}s`} />` |
| `Tabs`, `TabsList`, `TabsTrigger`, `TabsContent` | Radix tabs with underline style. |
| `SegmentedControl` | `<SegmentedControl aria-label="Theme" value onValueChange options={[{ value: 'dark', label: 'Dark', icon }]} />` (arrow keys move). |
| `Dialog` | `<Dialog open onOpenChange title description footer={<Button…/>} size="sm\|md\|lg\|xl">body</Dialog>` |
| `ConfirmDialog` | `<ConfirmDialog open onOpenChange title destructive confirmLabel onConfirm={async () => …} />` — spinner while `onConfirm` runs, stays open if it throws. |
| `Popover`, `PopoverTrigger`, `PopoverContent` | Glass popover. `PopoverClose` to close from inside. |
| `DropdownMenu*` | `DropdownMenu > DropdownMenuTrigger asChild + DropdownMenuContent > DropdownMenuItem icon shortcut destructive onSelect`; also `CheckboxItem`, `RadioGroup` + `RadioItem description`, `Label`, `Separator`, `Sub`. |
| `ContextMenu*` | Same items for right-click: `ContextMenu > ContextMenuTrigger asChild + ContextMenuContent > ContextMenuItem`. |
| `Tooltip` | `<Tooltip content="Copy" shortcut="mod+c"><button…/></Tooltip>`. `TooltipProvider` is mounted once by the shell. |
| Toasts | `import { toast } from '@/stores'` → `toast.success(t('saved'))`, `toast.error(error, t('saveFailed'))`, `toast.push({ kind, title, action: { label, run } })`. `ToastViewport` is mounted by the shell. |
| `Badge` | `<Badge tone="neutral\|accent\|success\|warning\|danger\|info" icon>Review</Badge>` |
| `StatusDot` | `<StatusDot tone="success" pulse label="Running" />` |
| `Kbd` | `<Kbd keys="mod+shift+k" />` → ⌘⇧K on macOS, Ctrl+Shift+K elsewhere. Helpers: `formatShortcut`, `matchesShortcut(event, 'mod+k', platform)`, `usePlatform()`. |
| `Spinner`, `Skeleton` | `<Spinner size={14} />`, `<Skeleton className="h-4 w-40" />` (shimmer stops under reduced motion). |
| `EmptyState` | `<EmptyState icon title description action />` |
| `Notice` | Inline status row: `<Notice tone="warning" icon title action>text</Notice>` |
| `ScrollArea` | Themed overlay scrollbars; forwards the ref to the viewport element. |
| `Card`, `Rows` | Matte card (`interactive` for clickable cards); `Rows` = divided list inside `<Card padded={false}>`. |
| `Field` | `<Field label hint error layout="stack\|row"><Input/></Field>` — wires id, `aria-describedby`, `aria-invalid` into the child. |
| `Section` | Settings-style section: `<Section title description actions>…</Section>` |
| `FeatureBoundary` | Error boundary + Suspense used by the shell around each lazily mounted feature. |

Accessibility: every interactive kit component has a visible focus ring (`:focus-visible`), icon-only
buttons require a `label`, motion collapses under `prefers-reduced-motion`, blur is removed under
`prefers-reduced-transparency` or the "Reduce transparency" setting.
