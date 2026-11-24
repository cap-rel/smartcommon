import toast from "react-hot-toast";
import { FaLocationDot } from "react-icons/fa6";
import { RiCloseLargeLine } from "react-icons/ri";

import { applyFunctionIfNotNil, locate, isEmptyValue, createLogger } from "lib/utils";
import { Button, Label } from "lib/components";
import { useStates, useField, useVariantMerger } from "lib/hooks";

import { DEFAULT_LABELS, propTypes } from "./props";

const glog = createLogger("Gps");

// A point is empty when absent or when its coordinates are blank
// (["", ""], [null, null]): such values may come from the caller.
const isEmptyPoint = (point) => isEmptyValue(point) || (globalThis.Array.isArray(point) && point.every(isEmptyValue));

// With `multiple`, the value is a list of [lat, lng] points.
const pointsOf = (value) => (globalThis.Array.isArray(value) ? value.filter((point) => !isEmptyPoint(point)) : []);

export const Gps = props => {
  const { variantProps, mergeProps } = useVariantMerger("Gps", props);

  const {
    name,
    value,
    defaultValue,
    onChange = () => {},
    onLocate,

    required,
    disabled,
    readOnly,

    multiple = false,

    labels: userLabels = {},
  } = variantProps;

  const labels = { ...DEFAULT_LABELS, ...userLabels };

  const isEmptyField = (currentValue) => (multiple ? pointsOf(currentValue).length === 0 : isEmptyPoint(currentValue));

  const errors = (currentValue) => ({
    required: {
      condition: required && isEmptyField(currentValue),
      message: labels.requiredError,
    },
  });

  const { currentValue, setValue, isFormSubmitted, isFormSubmitting, filteredErrors } = useField({ name, defaultValue, value, onChange, errors, formSubmitted: variantProps.formSubmitted, onError: variantProps.onError });

  const { states, set } = useStates({ initialStates: { isLocating: false }, debug: false });

  const { isLocating } = states;

  const isLocked = disabled || readOnly || isFormSubmitting;
  const points = pointsOf(currentValue);

  const geoLocate = () => {
    if (isLocked || isLocating) return;

    set("isLocating", true);

    const onFailure = () => {
      toast.error(labels.locateError);
      set("isLocating", false);
    };

    // Without the Geolocation API (insecure origin, old WebView) the call
    // throws at once: the button must not stay stuck on its spinner.
    if (!globalThis.navigator?.geolocation) {
      glog.error("Geolocation API unavailable");
      onFailure();
      return;
    }

    try {
      locate(
        (coords, position) => {
          // multiple: each location adds a point, single: it replaces it.
          setValue(multiple ? [...points, coords] : coords);
          applyFunctionIfNotNil(onLocate, position.coords, position);
          toast.success(labels.locateSuccess);
          set("isLocating", false);
        },
        onFailure,
      );
    } catch (err) {
      glog.error("Geolocation call failed", err);
      onFailure();
    }
  };

  const deletePoint = (e, index) => {
    e.preventDefault();
    if (isLocked) return;
    setValue([...points.slice(0, index), ...points.slice(index + 1)]);
  };

  const stateText = multiple
    ? (points.length > 0 ? labels.savedCount(points.length) : labels.emptyState)
    : (!isEmptyPoint(currentValue) ? labels.savedState : labels.emptyState);

  // Hidden inputs carry the coordinates for a native form submit.
  const hiddenPoints = multiple ? points : [currentValue];

  return (
    <Label
      { ...variantProps}
      showErrors={isFormSubmitted}
      errors={filteredErrors}
      mergeProps={mergeProps}
    >
      {multiple && points.length > 0 &&
        <ul { ...mergeProps("pointList", props => ({
          ...props,
          className: `flex flex-col gap-app-xxs mb-app-xs`
        }))}>
          {points.map((point, index) => (
            <li key={`${point[0]},${point[1]},${index}`} { ...mergeProps("point", props => ({
              ...props,
              className: `flex items-center gap-app-xs rounded-app-md bg-soft-bg px-app-xs py-app-xxs text-app-sm`
            }))}>
              <span className="grow truncate">{`${point[0]}, ${point[1]}`}</span>
              <Button { ...mergeProps("DeleteButton", props => ({
                icon: RiCloseLargeLine,
                ...props,
                disabled: isLocked,
                onClick: e => {
                  deletePoint(e, index);
                  applyFunctionIfNotNil(props.onClick, e);
                },
                buttonProps: {
                  "aria-label": labels.deletePoint(index + 1),
                  ...props.buttonProps,
                  className: `p-0 bg-transparent text-soft-text`
                }
              }))} />
            </li>
          ))}
        </ul>
      }
      <div { ...mergeProps("buttonContainer", props => ({
        ...props,
        className: `rounded-md bg-soft-bg flex items-center gap-app-xs`
      }))}>
        {hiddenPoints.map((point, index) => (
          <span key={index} hidden>
            <input name={name} onChange={() => {}} value={point?.[0] ?? ""} hidden />
            <input name={name} onChange={() => {}} value={point?.[1] ?? ""} hidden />
          </span>
        ))}
        <Button { ...mergeProps("LocateButton", props => ({
          icon: FaLocationDot,
          ...props,
          loading: isLocating,
          disabled: disabled || readOnly,
          onClick: e => {
            e.preventDefault();
            geoLocate();
            applyFunctionIfNotNil(props.onClick, e);
          }
        }))}>
          {labels.locateButton}
        </Button>
        <div { ...mergeProps("location", props => props)}>
          {stateText}
        </div>
      </div>
    </Label>
  );
};

Gps.propTypes = propTypes;
