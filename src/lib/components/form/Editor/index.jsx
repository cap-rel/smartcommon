import { useId, useRef } from "react";
import { FaEye, FaMarkdown } from "react-icons/fa6";
import { marked } from "marked";
import DOMPurify from "dompurify";
import { twMerge } from "tailwind-merge";
import { isNil } from "lodash";

import { Label, Textarea, Button } from "lib/components";
import { useStates, useVariantMerger } from "lib/hooks";
import { applyFunctionIfNotNil } from "lib/utils";

import { propTypes, DEFAULT_LABELS } from "./props";

// Label renders the required star through the `starProps` slot.
// `requiredStarProps` is the former name of that slot: it still applies when
// `starProps` is not given.
const withStarProps = (props) => (
  isNil(props.starProps) && !isNil(props.requiredStarProps)
    ? { ...props, starProps: props.requiredStarProps }
    : props
);

// The preflight reset strips headings, lists, quotes and code of their
// look: the rendered markdown gets it back here, scoped to the preview.
const PREVIEW_CLASS_NAME = `
  [&_h1]:text-app-2xl [&_h1]:font-app-semibold [&_h1]:mb-app-xs
  [&_h2]:text-app-xl [&_h2]:font-app-semibold [&_h2]:mb-app-xs
  [&_h3]:text-app-lg [&_h3]:font-app-semibold [&_h3]:mb-app-xs
  [&_h4]:font-app-semibold [&_h5]:font-app-semibold [&_h6]:font-app-semibold
  [&_p]:mb-app-xs [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-app-lg [&_ol]:pl-app-lg [&_ul]:mb-app-xs [&_ol]:mb-app-xs
  [&_a]:underline [&_a]:text-primary [&_strong]:font-app-semibold [&_em]:italic
  [&_blockquote]:border-l-4 [&_blockquote]:border-soft-border [&_blockquote]:pl-app-xs [&_blockquote]:italic
  [&_code]:font-mono [&_code]:text-app-sm [&_pre]:overflow-x-auto [&_pre]:mb-app-xs [&_hr]:my-app-xs [&_hr]:border-soft-border
`;

export const Editor = ({
  label,
  labelRow = false,
  help,
  onValueChange = () => {},

  containerProps,
  labelContainerProps,
  labelProps,
  requiredStarProps,
  starProps,
  helpProps,
  textareaContainerProps,
  textareaProps,
  htmlProps,
  buttonContainerProps,
  mdButtonProps,
  mdButtonIconProps,
  mdButtonLabelProps,
  htmlButtonProps,
  htmlButtonIconProps,
  htmlButtonLabelProps,
  labels: userLabels,
  ...props
}) => {

  // Label reads its slots through mergeProps, that is from what
  // useVariantMerger receives: the Label slots pulled out above go back in.
  const { variantProps, mergeProps, mergeQuickProps, setParams } = useVariantMerger("Editor", withStarProps({
    ...props,
    containerProps,
    labelContainerProps,
    labelProps,
    requiredStarProps,
    starProps,
    helpProps,
    labels: userLabels,
  }));

  // Theme labels (through useVariantMerger) overridden by the `labels` prop.
  const labels = { ...DEFAULT_LABELS, ...variantProps.labels };

  const textareaPs = { ...props, ...textareaProps };
  const { required, readOnly, disabled, id, value, defaultValue } = textareaPs;

  // One id per editor, shared by the textarea and the label pointing at it.
  const generatedId = useId();
  const textareaId = id ?? generatedId;

  const textareaPsForLabel = { disabled, required, readOnly, id: textareaId };

  // Label slots (container, label, star, help...) are read through mergeProps.
  const allLabelPs = { label, labelRow, help, ...textareaPsForLabel };

  // Ref to access textarea element for height measurement
  const textareaContainerRef = useRef(null);

  const initialStates = {
    localValue: defaultValue ?? "",
    isViewMode: false,
    textareaHeight: 200 // Default fallback height
  };

  const { states, set } = useStates({ initialStates, debug: false });

  const { localValue, isViewMode, textareaHeight } = states;

  const realValue = value ?? localValue;

  // Uncontrolled (no `value`), the editor keeps the text itself; either way
  // the consumer hears of each change. A raw `onChange` gets what Textarea
  // passes: (value, errors).
  const handleTextareaOnChange = (newValue, errors) => {
    if (isNil(value)) {
      set("localValue", newValue);
    }
    onValueChange(newValue);
    applyFunctionIfNotNil(textareaPs.onChange, newValue, errors);
  };

  const switchToMarkDown = (e) => {
    e.preventDefault();
    set("isViewMode", false);
  };

  const switchToView = (e) => {
    e.preventDefault();
    // Capture textarea height before switching to view mode
    const textarea = textareaContainerRef.current?.querySelector("textarea");
    if (textarea) {
      set("textareaHeight", textarea.getBoundingClientRect().height);
    }
    set("isViewMode", true);
  };

  return (
    <Label { ...allLabelPs} mergeProps={mergeProps}>
      <div
        ref={textareaContainerRef}
        { ...textareaContainerProps}
        className={twMerge(`rounded-md col`, textareaContainerProps?.className)}
      >
        <Textarea
          placeholder={label ? `${label}...` : ""}
          { ...textareaPs}
          id={textareaId}
          onChange={handleTextareaOnChange}
          value={realValue}
          className={twMerge(`rounded-b-none border-b-0 focus:ring-0 ${isViewMode ? "hidden" : ""}`, textareaPs?.className)}
        />
        <div
          { ...htmlProps}
          data-editor-preview="true"
          dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(marked(realValue)) }}
          style={{ "--height": `${textareaHeight}px`, ...htmlProps?.style }}
          className={twMerge(`p-2 rounded-t-md border border-b-0 bg-strong border-soft-border overflow-y-auto h-(--height) ${PREVIEW_CLASS_NAME} ${!isViewMode ? "hidden" : ""}`, htmlProps?.className)}
        />
        <div
          { ...buttonContainerProps}
          className={twMerge(`row-v-center rounded-b-md rounded-t-none`, buttonContainerProps?.className)}
        >
          <Button
            { ...mdButtonProps}
            disabled={!isViewMode}
            onClick={switchToMarkDown}
            className={twMerge(`flex-1 p-2 rounded-none rounded-bl-md col-h-center gap-1 rounded-tl-none`, mdButtonProps?.className)}
          >
            <FaMarkdown
              { ...mdButtonIconProps}
              className={twMerge(`text-3xl`, mdButtonIconProps?.className)}
            />
            <div
              { ...mdButtonLabelProps}
              className={twMerge(`italic font-semibold`, mdButtonLabelProps?.className)}
            >
              {labels.markdownButton}
            </div>
          </Button>
          <Button
            { ...htmlButtonProps}
            disabled={isViewMode}
            onClick={switchToView}
            className={twMerge(`flex-1 p-2 rounded-none rounded-br-md bg-secondary col-full-center gap-1 rounded-tr-none`, htmlButtonProps?.className)}
          >
            <FaEye
              { ...htmlButtonIconProps}
              className={twMerge(`text-3xl`, htmlButtonIconProps?.className)}
            />
            <div
              { ...htmlButtonLabelProps}
              className={twMerge(`italic font-semibold`, htmlButtonLabelProps?.className)}
            >
              {labels.previewButton}
            </div>
          </Button>
        </div>
      </div>
    </Label>
  );
};

Editor.propTypes = propTypes;