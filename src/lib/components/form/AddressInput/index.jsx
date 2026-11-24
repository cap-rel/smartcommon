import { useRef, useEffect, useId } from 'react';
import { FaSearchLocation } from 'react-icons/fa';
import { isEmpty, isString } from 'lodash';

import { useStates, useField, useVariantMerger } from 'lib/hooks';
import { Label, Input } from 'lib/components';
import { getFieldErrorAria } from 'lib/components/form/tools/Label/fieldErrors';

import { propTypes, DEFAULT_LABELS } from "./props";
import { createLogger } from "lib/utils";

const log = createLogger("AddressInput");

export const AddressInput = (props) => {
  const { variantProps, mergeProps } = useVariantMerger("AddressInput", props);

  const { 
    id,
    label,
    name,
    defaultValue,
    value,
    onChange,
    disabled = false,
    readOnly = false,
    error,
    labels: userLabels = {},
  } = variantProps;

  const labels = { ...DEFAULT_LABELS, ...userLabels };

  // Same id on the <label htmlFor> and on the inner <input>, generated when
  // the consumer passes none (as Input does).
  const generatedId = useId();
  const inputId = id ?? generatedId;

  const initialStates = {
    suggestions: [],
    isSearching: false,
  };

  const { states, set } = useStates({ initialStates });

  const { suggestions, isSearching } = states;

  const errors = (currentValue) => ({});
  
  const { currentValue, setValue, isFormSubmitted, isFormSubmitting, filteredErrors } = useField({ name, defaultValue, value, onChange, errors, formSubmitted: variantProps.formSubmitted, onError: variantProps.onError });

  // A disabled or read-only field neither changes nor looks addresses up.
  const isLocked = disabled || readOnly || isFormSubmitting;

  const fetchSuggestions = async (query) => {
    // Abort any pending request before starting a new one
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    abortControllerRef.current = new AbortController();

    try {
      const response = await fetch(
        `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&addressdetails=1&limit=10`,
        { signal: abortControllerRef.current.signal }
      );

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const json = await response.json();
      const suggestions = (json ?? []).map((item) => {
        const { house_number, building_number, road, street, highway, postcode, zipcode, postal_code, city, municipality, town, village, hamlet, country, state, nation } = item.address ?? {};

        const finalNumber   = house_number ?? building_number ?? "";
        const finalRoad     = road ?? street ?? highway ?? "";
        const finalCode     = postcode ?? zipcode ?? postal_code ?? "";
        const finalCity     = city ?? municipality ?? town ?? village ?? hamlet ?? "";
        const finalCountry  = country ?? state ?? nation ?? "";

        return `${finalNumber && finalNumber + " "}${finalRoad && finalRoad + " "}${finalCode && finalCode + " "}${finalCity && finalCity + " "}${finalCountry}`;
      });

      set("suggestions", suggestions);
    } catch (error) {
      // Ignore abort errors (normal behavior when request is cancelled)
      if (error.name === "AbortError") {
        return;
      }
      set("suggestions", []);
      log.error("Address search failed:", error.message);
    } finally {
      set("isSearching", false);
    }
  };

  const searchTimeoutRef = useRef(null);
  const abortControllerRef = useRef(null);
  const containerRef = useRef(null);

  const hasSuggestions = !isEmpty(suggestions);

  // The open list closes on a press outside the field or on Escape. Not on
  // the input blur: it fires before the click on a suggestion lands, so the
  // list would vanish under the finger.
  useEffect(() => {
    if (!hasSuggestions) {
      return undefined;
    }
    const closeOnOutsidePress = (e) => {
      if (!containerRef.current?.contains(e.target)) {
        set("suggestions", []);
      }
    };
    document.addEventListener("pointerdown", closeOnOutsidePress);
    return () => document.removeEventListener("pointerdown", closeOnOutsidePress);
  }, [hasSuggestions, set]);

  // Cleanup timeout and abort pending fetch on unmount
  useEffect(() => {
    return () => {
      if (searchTimeoutRef.current) {
        clearTimeout(searchTimeoutRef.current);
      }
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  // Locking the field drops the pending lookup and the open list.
  useEffect(() => {
    if (!disabled && !readOnly) {
      return;
    }
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    set("suggestions", []);
    set("isSearching", false);
  }, [disabled, readOnly, set]);

  const handleInputOnChange = (newValue) => {
    if (isLocked) {
      return;
    }

    set("suggestions", []);
    setValue(newValue);

    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }

    if (newValue.trim().length > 4) {
      set("isSearching", true);
      searchTimeoutRef.current = setTimeout(() => fetchSuggestions(newValue), 1000);
    } else {
      set("isSearching", false);
    }
  };

  const handleSelectionOnClick = (newValue) => {
    if (isLocked) {
      return;
    }

    setValue(newValue)
    set("suggestions", []);
  };

  return (
    <Label
      { ...variantProps}
      id={inputId}
      showErrors={isFormSubmitted}
      errors={filteredErrors}
      mergeProps={mergeProps}
    >
      <div { ...mergeProps("relativeContainer", props => ({
        ...props,
        ref: containerRef,
        onKeyDown: e => {
          if (e.key === "Escape" && hasSuggestions) {
            e.stopPropagation();
            set("suggestions", []);
          }
          props.onKeyDown?.(e);
        },
        className: `relative`
      }))}>
        <Input { ...mergeProps("Input", props => ({
          ...props,
          // variant varchar
          id: inputId,
          disabled,
          readOnly: readOnly || isFormSubmitting,
          inputProps: {
            // The inner Input has no label of its own and would take the
            // placeholder as accessible name, hiding the visible label.
            // A consumer aria-label still wins.
            ...(isString(label) && !isEmpty(label) ? { "aria-label": label } : {}),
            ...props.inputProps,
            // aria-invalid + aria-describedby pointing at the messages the
            // outer Label renders.
            ...getFieldErrorAria({ id: inputId, showErrors: isFormSubmitted, errors: filteredErrors, error }, props.inputProps),
          },
          loading: isSearching,
          inputIcon: <FaSearchLocation />,
          placeholder: props.placeholder ?? labels.searchPlaceholder,
          onChange: value => {
            handleInputOnChange(value)
          },
          value: currentValue,
        }))}
         
        />
        {(!isLocked && hasSuggestions) && (
          <ul { ...mergeProps("suggestionsContainer", props => ({
            ...props,
            className: `absolute z-10 top-[calc(100%+4px)] max-h-80 left-0 right-0 bg-strong col border border-strong-border rounded-md overflow-y-auto shadow-2xl`
          }))}>
            {suggestions.map((suggestion, SI) => (
              // A button per suggestion: reachable with Tab, picked with
              // Enter or Space like a click.
              <li key={`suggestion${SI}`} { ...mergeProps("suggestion", props => ({
                ...props,
                className: `bg-strong`
              }))}>
                <button { ...mergeProps("suggestionButton", props => ({
                  ...props,
                  type: "button",
                  onClick: e => {
                    handleSelectionOnClick(suggestion);
                    props.onClick?.(e);
                  },
                  className: `w-full text-left p-2 duration-100 active:brightness-soft outline-none focus-visible:ring-2 focus-visible:ring-primary`
                }))}>
                  {suggestion}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Label>
  );
};

AddressInput.propTypes = propTypes;