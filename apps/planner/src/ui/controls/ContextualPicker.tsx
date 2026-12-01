import * as Popover from '@radix-ui/react-popover';
import { Command } from 'cmdk';
import {
  Fragment,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
  type Ref,
} from 'react';
import {
  useControlElementId,
  type FindingMarkProps,
  type FindingTargetProps,
} from '@planner/ui/feedback/useFindingTarget';
import { ArtworkIcon, type ArtworkSource } from '@planner/ui/artwork/ArtworkIcon';
import { showTruncatedTitle } from './truncatedTitle';
import { hintProps } from './hint';
import { NotedText } from './NotedText';
import { OnionArtworkIcon, OnionMark, onionMarkName } from './OnionMark';

import type {
  ContextualPickerItem,
  ContextualPickerModel,
  ContextualPickerSection,
} from '@planner/projections/contextual/contextualPicker';
import { TextGlyph } from './TextGlyph';

interface ContextualPickerProps<T> {
  readonly findingTarget?: FindingTargetProps;
  /** Findings of an owner this picker repairs without being its navigation target. */
  readonly findingMark?: FindingMarkProps;
  readonly ariaLabel?: string;
  readonly cancelLabel?: string;
  readonly choiceLabel?: string;
  readonly closeOnSelect?: boolean;
  readonly disabled?: boolean;
  /** Disables the picker with this hint while still showing its current value. */
  readonly disabledHint?: string;
  /** Disables the picker without a hint while still showing its current value. */
  readonly locked?: boolean;
  readonly id: string;
  readonly label: string;
  /** The field label's full name, on hover and as its accessible name, where the label is a short badge. */
  readonly labelHint?: string;
  /** A note on the field label's words, shown on hover or keyboard focus of the label. */
  readonly labelNote?: string | undefined;
  /** An image shown before the field label. */
  readonly labelIcon?: ArtworkSource | undefined;
  readonly layout?: 'inline' | 'stacked';
  readonly loading?: boolean;
  readonly model: ContextualPickerModel<T>;
  /** The option under the pointer or keyboard highlight while the list is open. */
  readonly onActiveChange?: (item: ContextualPickerItem<T> | undefined) => void;
  /** Runs once the closed list hands focus back; preventing it keeps focus where it moved. */
  readonly onCloseAutoFocus?: (event: Event) => void;
  readonly onOpenChange?: (open: boolean) => void;
  readonly onSelect: (value: T) => void;
  readonly open?: boolean;
  readonly placeholder: string;
  readonly side?: 'top' | 'bottom';
  readonly triggerLabel?: string;
  /** Every label the trigger can show; it keeps the widest one's width so it never shifts. */
  readonly triggerSizingLabels?: readonly string[];
  /**
   * `content` sizes the trigger to its shown text, so it reads inline with a label;
   * `icon` shows only the value's icon as a chip, its name on hover and as its name.
   */
  readonly triggerSize?: 'field' | 'content' | 'icon';
  /** An icon chip's rarity, drawn as its ring. */
  readonly triggerRarity?: string | undefined;
  /** A short fixed list opens without a search field. */
  readonly searchable?: boolean;
  /** What separates trigger parts; a middle dot by default. */
  readonly triggerPartsSeparator?: string;
  /** Hover explanation for the current value of an enabled trigger. */
  readonly triggerHint?: string;
  /** An image shown before the trigger's text. */
  readonly triggerIcon?: ArtworkSource | undefined;
  /** An image shown after the trigger's text, such as a pickup the value adds. */
  readonly triggerTrailIcon?: ArtworkSource | undefined;
  /** The value carries the Vow of Forfeit's Onion: its icon wears the Onion corner. */
  readonly triggerOnion?: boolean;
  /**
   * An empty icon chip shows `?`: the value may stay unknown. Without it an empty chip is a
   * dashed slot still to choose.
   */
  readonly triggerUnknown?: boolean;
  /** A short mark on the trigger icon's corner, such as its slot ("C1"). */
  readonly triggerBadge?: string;
  /** A list value shown as each member's icon before its name, joined like the trigger label. */
  readonly triggerParts?: readonly {
    readonly label: string;
    readonly icon: ArtworkSource | undefined;
  }[];
  /** An image shown before an option's text. */
  readonly itemIcon?: (item: ContextualPickerItem<T>) => ArtworkSource | undefined;
  /** An option's own face in place of its text, such as a room with its number. */
  readonly itemFace?: (item: ContextualPickerItem<T>) => ReactNode;
  /** An image shown at the start of an option's trailing figures. */
  readonly itemTrailIcon?: (item: ContextualPickerItem<T>) => ArtworkSource | undefined;
  /** An add list: nothing in it is ever selected, so its options keep no check column. */
  readonly insertion?: boolean;
  /** Marks a retained value the current context cannot produce. */
  readonly invalid?: boolean;
  /** Marks a local customization issue this picker repairs. */
  readonly hasIssues?: boolean;
}

/** Figures an option shows after its name, said as its description. */
export interface ContextualPickerTrail {
  readonly node: ReactNode;
  readonly description: string;
}

function itemValue<T>(item: ContextualPickerItem<T>): string {
  return `${item.label} ${item.key}`;
}

const countHint = 'Entries of this reward left in the bag for this draw.';

function PickerSection<T>({
  countHinted = false,
  groupRef,
  insertion = false,
  itemFace,
  itemHint,
  itemIcon,
  itemTrail,
  itemTrailIcon,
  onSelect,
  section,
}: {
  readonly itemFace?: ((item: ContextualPickerItem<T>) => ReactNode) | undefined;
  readonly itemHint?: ((item: ContextualPickerItem<T>) => string | undefined) | undefined;
  readonly itemTrail?:
    ((item: ContextualPickerItem<T>) => ContextualPickerTrail | undefined) | undefined;
  readonly itemTrailIcon?:
    ((item: ContextualPickerItem<T>) => ArtworkSource | undefined) | undefined;
  /** Whether this section's heading explains the options' bag counts. */
  readonly countHinted?: boolean;
  readonly groupRef?: Ref<HTMLDivElement>;
  readonly insertion?: boolean;
  readonly itemIcon?: ((item: ContextualPickerItem<T>) => ArtworkSource | undefined) | undefined;
  readonly onSelect: (item: ContextualPickerItem<T>) => void;
  readonly section: ContextualPickerSection<T>;
}) {
  return (
    <Command.Group heading={section.label} value={section.key} ref={groupRef}>
      {countHinted && (
        // The counts' column label; outside the heading, which assistive technology skips.
        <div className="contextual-picker-count-heading">
          <span
            className="contextual-picker-count-label"
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.stopPropagation();
            }}
            tabIndex={0}
            {...hintProps(countHint)}
          >
            Bag
          </span>
        </div>
      )}
      {section.items.map((item) => {
        const icon = itemIcon?.(item);
        const face = itemFace?.(item);
        const trail = itemTrail?.(item);
        return (
          <Command.Item
            {...hintProps(itemHint?.(item), undefined, item.ariaLabel ?? item.label)}
            aria-description={
              item.count === undefined && trail === undefined
                ? undefined
                : [
                    item.count === undefined ? undefined : `${item.count} left in bag`,
                    trail?.description,
                  ]
                    .filter((text) => text !== undefined)
                    .join(' ')
            }
            aria-label={item.ariaLabel ?? (trail === undefined ? undefined : item.label)}
            data-candidate-state={item.state}
            data-has-icon={itemIcon === undefined ? undefined : true}
            data-insertion={insertion || undefined}
            data-selected-value={item.selected}
            disabled={item.disabled}
            key={item.key}
            keywords={[section.label, ...(item.explanations ?? [])]}
            onSelect={() => onSelect(item)}
            value={itemValue(item)}
          >
            {insertion ? null : (
              <span className="contextual-picker-item-indicator" aria-hidden="true">
                {item.selected ? '✓' : item.state === 'forced' ? '!' : ''}
              </span>
            )}
            {itemIcon === undefined ? null : (
              <ArtworkIcon className="contextual-picker-item-icon" source={icon} />
            )}
            <span className="contextual-picker-item-copy">
              {face === undefined ? (
                <span className="contextual-picker-item-label">{item.label}</span>
              ) : (
                <span className="contextual-picker-item-face">{face}</span>
              )}
              {item.explanations?.map((reason) => (
                <span className="contextual-picker-item-explanation" key={reason}>
                  {reason}
                </span>
              ))}
            </span>
            {(item.count !== undefined ||
              item.status !== undefined ||
              item.onion === true ||
              trail !== undefined ||
              itemTrailIcon?.(item) !== undefined) && (
              <span className="contextual-picker-item-trail">
                {item.onion === true ? <OnionMark named /> : null}
                {trail?.node}
                {itemTrailIcon?.(item) === undefined ? null : (
                  <ArtworkIcon
                    className="contextual-picker-item-trail-icon"
                    source={itemTrailIcon(item)}
                  />
                )}
                {item.count !== undefined && (
                  <span aria-hidden="true" className="contextual-picker-item-count">
                    {item.count}
                  </span>
                )}
                {item.status !== undefined && (
                  <span className="contextual-picker-item-state">{item.status}</span>
                )}
              </span>
            )}
          </Command.Item>
        );
      })}
    </Command.Group>
  );
}

/** A picker's list alone, for a popover its caller hosts, such as one step of several. */
export function ContextualPickerList<T>({
  cancelLabel,
  choicesLabel,
  insertion = false,
  itemFace,
  itemHint,
  itemIcon,
  itemTrail,
  itemTrailIcon,
  loading,
  model,
  onActiveChange,
  onCancel,
  onSelect,
  searchable = true,
  stepLabel,
}: {
  readonly cancelLabel?: string;
  readonly choicesLabel: string;
  readonly insertion?: boolean;
  /** What an option shows in place of its name, such as a door's icons. */
  readonly itemFace?: ((item: ContextualPickerItem<T>) => ReactNode) | undefined;
  /** An option's hover hint, such as why it cannot be picked. */
  readonly itemHint?: ((item: ContextualPickerItem<T>) => string | undefined) | undefined;
  readonly itemIcon?: ((item: ContextualPickerItem<T>) => ArtworkSource | undefined) | undefined;
  /** What an option shows at the start of its trailing figures, such as its price. */
  readonly itemTrail?:
    ((item: ContextualPickerItem<T>) => ContextualPickerTrail | undefined) | undefined;
  readonly itemTrailIcon?:
    ((item: ContextualPickerItem<T>) => ArtworkSource | undefined) | undefined;
  readonly loading: boolean;
  readonly model: ContextualPickerModel<T>;
  /** The item under the pointer or keyboard highlight. */
  readonly onActiveChange?: (item: ContextualPickerItem<T> | undefined) => void;
  readonly onCancel: () => void;
  readonly onSelect: (item: ContextualPickerItem<T>) => void;
  /** Without search, the list itself takes focus and the arrow keys. */
  readonly searchable?: boolean;
  readonly stepLabel?: string;
}) {
  const [query, setQuery] = useState('');
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!searchable) root.current?.focus({ preventScroll: true });
    // Focuses once when the list opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const items = model.sections.flatMap((section) => section.items);
  // The highlight is controlled only when its owner follows it; it starts on the first item.
  const [activeValue, setActiveValue] = useState(() =>
    items[0] === undefined ? '' : itemValue(items[0]),
  );
  useEffect(() => {
    onActiveChange?.(items.find((item) => itemValue(item) === activeValue));
    // Reports the initial highlight once; later moves report through cmdk.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [collapsibleOpen, setCollapsibleOpen] = useState(false);
  const collapsibleGroup = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const previousLoading = useRef(loading);
  const collapsible = model.sections.find((section) => section.collapsible);
  const ordinarySections = model.sections.filter((section) => !section.collapsible);
  // The list's first heading explains the counts once, not each option.
  const countHintedKey = items.some((item) => item.count !== undefined)
    ? (ordinarySections[0] ?? collapsible)?.key
    : undefined;

  useEffect(() => {
    if (collapsibleOpen && list.current !== null && collapsibleGroup.current !== null) {
      list.current.scrollTop = collapsibleGroup.current.offsetTop;
    }
  }, [collapsibleOpen]);

  useEffect(() => {
    const loadingFinished = previousLoading.current && !loading;
    previousLoading.current = loading;
    if ((!loading && stepLabel !== undefined) || loadingFinished) {
      input.current?.focus({ preventScroll: true });
    }
  }, [loading, stepLabel]);

  const select = (item: ContextualPickerItem<T>): void => {
    onSelect(item);
    if (!item.disabled) {
      setQuery('');
    }
  };

  return (
    <>
      {stepLabel === undefined ? null : <p className="contextual-picker-step-label">{stepLabel}</p>}
      {loading ? (
        <p className="contextual-picker-loading" role="status">
          Evaluating {choicesLabel.toLowerCase()} choices…
        </p>
      ) : (
        <Command
          label={`${choicesLabel} choices`}
          ref={root}
          shouldFilter={searchable}
          {...(searchable ? {} : { tabIndex: -1 })}
          {...(onActiveChange === undefined
            ? {}
            : {
                value: activeValue,
                onValueChange: (value: string) => {
                  setActiveValue(value);
                  onActiveChange(items.find((item) => itemValue(item) === value.trim()));
                },
              })}
        >
          {searchable ? (
            <Command.Input
              aria-label={`Search ${choicesLabel.toLowerCase()} choices`}
              onValueChange={setQuery}
              placeholder={`Search ${choicesLabel.toLowerCase()}...`}
              ref={input}
              value={query}
            />
          ) : null}
          <Command.List ref={list}>
            {(query !== '' || collapsible === undefined) && (
              <Command.Empty>No matching choices.</Command.Empty>
            )}
            {ordinarySections.map((section) => (
              <PickerSection
                countHinted={section.key === countHintedKey}
                insertion={insertion}
                itemFace={itemFace}
                itemHint={itemHint}
                itemIcon={itemIcon}
                itemTrail={itemTrail}
                itemTrailIcon={itemTrailIcon}
                key={section.key}
                onSelect={select}
                section={section}
              />
            ))}
            {collapsibleOpen && collapsible !== undefined && (
              <PickerSection
                countHinted={collapsible.key === countHintedKey}
                groupRef={collapsibleGroup}
                insertion={insertion}
                itemFace={itemFace}
                itemHint={itemHint}
                itemIcon={itemIcon}
                itemTrail={itemTrail}
                itemTrailIcon={itemTrailIcon}
                onSelect={select}
                section={collapsible}
              />
            )}
          </Command.List>
          {collapsible !== undefined && (
            <button
              aria-expanded={collapsibleOpen}
              className="contextual-picker-disclosure"
              onClick={() => setCollapsibleOpen((value) => !value)}
              type="button"
            >
              <TextGlyph name={collapsibleOpen ? 'expanded' : 'collapsed'} />
              {collapsible.label} ({collapsible.items.length})
            </button>
          )}
        </Command>
      )}
      {cancelLabel === undefined ? null : (
        <button className="contextual-picker-cancel" onClick={onCancel} type="button">
          {cancelLabel}
        </button>
      )}
    </>
  );
}

export function ContextualPicker<T>({
  findingTarget,
  ariaLabel,
  cancelLabel,
  choiceLabel,
  closeOnSelect = true,
  disabled = false,
  disabledHint,
  locked = false,
  id: ownId,
  label,
  labelHint,
  labelNote,
  labelIcon,
  layout = 'stacked',
  loading = false,
  model,
  onActiveChange,
  onCloseAutoFocus,
  onOpenChange,
  onSelect,
  open: controlledOpen,
  placeholder,
  side = 'bottom',
  triggerLabel,
  triggerSizingLabels,
  triggerSize = 'field',
  triggerRarity,
  searchable = true,
  triggerPartsSeparator = ' · ',
  triggerHint,
  triggerIcon,
  triggerTrailIcon,
  triggerOnion = false,
  triggerUnknown = false,
  triggerBadge,
  triggerParts,
  itemFace,
  itemIcon,
  itemTrailIcon,
  insertion = false,
  invalid = false,
  hasIssues,
  findingMark,
}: ContextualPickerProps<T>) {
  // A copy shown elsewhere (the map's moment controls) keeps its element ids apart.
  const id = useControlElementId()(ownId);
  const [internalOpen, setInternalOpen] = useState(false);
  const [portalContainer, setPortalContainer] = useState<HTMLElement | null>(null);
  const captureTrigger = useCallback((node: HTMLButtonElement | null): void => {
    const container = node?.closest<HTMLElement>('dialog') ?? null;
    setPortalContainer((current) => (current === container ? current : container));
  }, []);
  const open = controlledOpen ?? internalOpen;
  const selected = model.selected;
  // A picker without a visible label names its choices after its accessible name.
  const choicesLabel = choiceLabel ?? (label === '' ? (ariaLabel ?? placeholder) : label);
  const authoringLocked = findingTarget?.['data-authoring-locked'] === true;
  const interactionDisabled = disabled || locked || disabledHint !== undefined || authoringLocked;
  const shownLabel = disabled ? placeholder : (triggerLabel ?? selected?.label ?? placeholder);
  const iconOnly = triggerSize === 'icon';
  const onion = triggerOnion && !disabled;
  // An icon chip keeps its field's label as its name and speaks its value after it,
  // then the Onion it carries.
  const shownName = onion ? `${shownLabel} · ${onionMarkName}` : shownLabel;
  const iconName = ariaLabel ?? (label === '' ? shownName : undefined);

  const triggerText =
    triggerSizingLabels === undefined ? (
      <span onMouseEnter={showTruncatedTitle}>{shownLabel}</span>
    ) : (
      <span className="contextual-picker-trigger-sized">
        <span onMouseEnter={showTruncatedTitle}>{shownLabel}</span>
        {triggerSizingLabels.map((sizingLabel) => (
          <span aria-hidden="true" key={sizingLabel}>
            {sizingLabel}
          </span>
        ))}
      </span>
    );

  function updateOpen(nextOpen: boolean): void {
    if (nextOpen && interactionDisabled) return;
    if (controlledOpen === undefined) {
      setInternalOpen(nextOpen);
    }
    onOpenChange?.(nextOpen);
  }

  function select(item: ContextualPickerItem<T>): void {
    if (item.disabled) {
      return;
    }
    onSelect(item.value);
    if (closeOnSelect) {
      updateOpen(false);
    }
  }

  return (
    <div
      className={`field-control contextual-picker${layout === 'inline' ? ' field-control-inline' : ''}`}
      {...(triggerSize === 'field' ? {} : { 'data-trigger-size': triggerSize })}
    >
      {label === '' ? null : (
        <label htmlFor={id} {...hintProps(labelHint, undefined, labelHint)}>
          {labelIcon === undefined ? null : (
            <ArtworkIcon className="artwork-label-icon" source={labelIcon} />
          )}
          {labelHint === undefined ? (
            <NotedText label={label} note={labelNote}>
              {label}
            </NotedText>
          ) : (
            <>
              <span aria-hidden="true">{label}</span>
              <span className="visually-hidden">{labelHint}</span>
            </>
          )}
        </label>
      )}
      <Popover.Root open={open} onOpenChange={updateOpen}>
        <Popover.Trigger asChild>
          <button
            aria-busy={loading || undefined}
            aria-expanded={open}
            aria-haspopup="listbox"
            aria-invalid={invalid || selected?.state === 'impossible' || undefined}
            {...(iconOnly
              ? iconName === undefined
                ? {}
                : { 'aria-label': iconName }
              : ariaLabel === undefined
                ? {}
                : { 'aria-label': ariaLabel })}
            className={
              iconOnly ? 'contextual-picker-trigger timeline-chip' : 'contextual-picker-trigger'
            }
            data-empty={(iconOnly && triggerIcon === undefined && !triggerUnknown) || undefined}
            data-unknown={(iconOnly && triggerIcon === undefined && triggerUnknown) || undefined}
            data-rarity={(iconOnly && triggerIcon !== undefined && triggerRarity) || undefined}
            data-candidate-state={selected?.state ?? 'unspecified'}
            data-has-issues={hasIssues || undefined}
            disabled={interactionDisabled}
            {...findingTarget}
            {...(findingMark === undefined || !findingMark['data-has-findings'] ? {} : findingMark)}
            {...hintProps(
              disabledHint ?? triggerHint ?? (iconOnly ? shownName : undefined),
              findingMark?.['aria-description'] ??
                findingTarget?.['aria-description'] ??
                selected?.explanations?.join(' '),
              iconOnly ? iconName : undefined,
            )}
            id={id}
            ref={(node) => {
              captureTrigger(node);
              findingTarget?.ref(node);
            }}
            type="button"
          >
            {iconOnly ? (
              triggerIcon === undefined || disabled ? (
                <>
                  {triggerUnknown && triggerIcon === undefined ? (
                    <span aria-hidden="true" className="timeline-chip-unknown">
                      ?
                    </span>
                  ) : null}
                  {triggerBadge === undefined || disabled ? null : (
                    <span
                      aria-hidden="true"
                      className="corner-badge text-badge timeline-chip-badge"
                    >
                      {triggerBadge}
                    </span>
                  )}
                </>
              ) : (
                <>
                  <OnionArtworkIcon
                    className="artwork-label-icon"
                    onion={onion}
                    source={triggerIcon}
                  />
                  {triggerBadge === undefined ? null : (
                    <span
                      aria-hidden="true"
                      className="corner-badge text-badge timeline-chip-badge"
                    >
                      {triggerBadge}
                    </span>
                  )}
                </>
              )
            ) : triggerParts !== undefined && triggerParts.length > 0 && !disabled ? (
              <span className="contextual-picker-trigger-parts" onMouseEnter={showTruncatedTitle}>
                {triggerParts.map((part, index) => (
                  <Fragment key={index}>
                    {index === 0 ? null : (
                      <span className="contextual-picker-trigger-separator">
                        {triggerPartsSeparator}
                      </span>
                    )}
                    <ArtworkIcon
                      className="contextual-picker-trigger-part-image"
                      source={part.icon}
                    />
                    <span>{part.label}</span>
                  </Fragment>
                ))}
              </span>
            ) : (triggerIcon === undefined && triggerTrailIcon === undefined) || disabled ? (
              onion ? (
                <span className="contextual-picker-trigger-value">
                  {triggerText}
                  <OnionMark named />
                </span>
              ) : (
                triggerText
              )
            ) : (
              <span className="contextual-picker-trigger-value">
                {triggerIcon === undefined ? null : triggerBadge === undefined ? (
                  <OnionArtworkIcon
                    className="contextual-picker-trigger-image"
                    onion={onion}
                    source={triggerIcon}
                  />
                ) : (
                  <span className="contextual-picker-trigger-badged">
                    <OnionArtworkIcon
                      className="contextual-picker-trigger-image"
                      onion={onion}
                      source={triggerIcon}
                    />
                    <span
                      aria-hidden="true"
                      className="corner-badge text-badge timeline-chip-badge"
                    >
                      {triggerBadge}
                    </span>
                  </span>
                )}
                {triggerText}
                {triggerTrailIcon === undefined ? null : (
                  <ArtworkIcon
                    className="contextual-picker-trigger-image"
                    source={triggerTrailIcon}
                  />
                )}
                {onion ? <span className="visually-hidden"> · {onionMarkName}</span> : null}
              </span>
            )}
          </button>
        </Popover.Trigger>
        <Popover.Portal container={portalContainer ?? undefined}>
          <Popover.Content
            align="start"
            className="contextual-picker-popover"
            data-multi-stage={!closeOnSelect || undefined}
            collisionPadding={12}
            {...(onCloseAutoFocus === undefined ? {} : { onCloseAutoFocus })}
            side={side}
            sideOffset={6}
          >
            <ContextualPickerList
              {...(cancelLabel === undefined ? {} : { cancelLabel })}
              choicesLabel={choicesLabel}
              insertion={insertion}
              itemFace={itemFace}
              itemIcon={itemIcon}
              itemTrailIcon={itemTrailIcon}
              key={choiceLabel ?? 'default'}
              loading={loading}
              model={model}
              {...(onActiveChange === undefined ? {} : { onActiveChange })}
              onCancel={() => updateOpen(false)}
              onSelect={select}
              searchable={searchable}
              {...(choiceLabel === undefined ? {} : { stepLabel: choiceLabel })}
            />
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );
}

/**
 * The same picker opened from a trigger the caller renders, such as a node on a
 * board; the popover opens to the trigger's right under a heading naming it,
 * or below a trigger whose own face names it, flipping or shifting within the
 * caller's collision boundary.
 */
export function ContextualPickerPopover<T>({
  children,
  choiceLabel,
  collisionBoundary,
  heading,
  itemFace,
  itemHint,
  itemIcon,
  loading = false,
  model,
  onActiveChange,
  onCloseAutoFocus,
  onOpenChange,
  onSelect,
  open,
  searchable,
  side = 'right',
}: {
  /** The trigger element; it keeps its own name, marks and position. */
  readonly children: ReactElement;
  readonly choiceLabel: string;
  /** The element the popover stays within, such as its editor; the viewport when absent. */
  readonly collisionBoundary?: Element | null;
  /** The list's visible heading; without one the list is named by `choiceLabel`. */
  readonly heading?: string;
  readonly itemFace?: (item: ContextualPickerItem<T>) => ReactNode;
  readonly itemHint?: (item: ContextualPickerItem<T>) => string | undefined;
  readonly itemIcon?: (item: ContextualPickerItem<T>) => ArtworkSource | undefined;
  /** Whether the options are still loading. */
  readonly loading?: boolean;
  readonly model: ContextualPickerModel<T>;
  readonly onActiveChange?: (item: ContextualPickerItem<T> | undefined) => void;
  /** Runs once the closed list hands focus back; preventing it keeps focus where it moved. */
  readonly onCloseAutoFocus?: (event: Event) => void;
  readonly onOpenChange: (open: boolean) => void;
  readonly onSelect: (value: T) => void;
  readonly open: boolean;
  /** Whether the list offers a search box. */
  readonly searchable: boolean;
  readonly side?: 'right' | 'bottom';
}) {
  const [portalContainer, setPortalContainer] = useState<HTMLElement | null>(null);
  const captureTrigger = useCallback((node: HTMLElement | null): void => {
    const container = node?.closest<HTMLElement>('dialog') ?? null;
    setPortalContainer((current) => (current === container ? current : container));
  }, []);
  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger asChild ref={captureTrigger}>
        {children}
      </Popover.Trigger>
      <Popover.Portal container={portalContainer ?? undefined}>
        <Popover.Content
          align="start"
          aria-label={heading ?? choiceLabel}
          className="contextual-picker-popover"
          {...(collisionBoundary == null ? {} : { collisionBoundary })}
          collisionPadding={12}
          {...(onCloseAutoFocus === undefined ? {} : { onCloseAutoFocus })}
          side={side}
          sideOffset={side === 'right' ? 8 : 6}
          sticky="always"
        >
          {heading === undefined ? null : <p className="contextual-picker-step-label">{heading}</p>}
          <ContextualPickerList
            choicesLabel={choiceLabel}
            itemFace={itemFace}
            itemHint={itemHint}
            itemIcon={itemIcon}
            loading={loading}
            model={model}
            {...(onActiveChange === undefined ? {} : { onActiveChange })}
            onCancel={() => onOpenChange(false)}
            onSelect={(item) => {
              if (item.disabled) return;
              onSelect(item.value);
              onOpenChange(false);
            }}
            searchable={searchable}
          />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
