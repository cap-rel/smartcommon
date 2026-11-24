import { castArray, isArray, isNil, isString } from "lodash";

import { cleanForComparison } from "lib/utils";

// Types kept out of the search bar (no meaningful text, or secret).
const NOT_SEARCHED = ["boolean", "checkbox", "password", "signature", "drawing"];

// Types whose value holds several searchable parts.
const MULTI_VALUED = ["multiCheckbox", "multiSelect", "array", "double", "gps"];

// Types searched by their value as is. Dolibarr spells "real" and
// "pricecy": the former "reel" / "pricey" spellings are still accepted.
const SINGLE_VALUED = [
  "radio", "select", "varchar", "mail", "phone", "ip", "link",
  "int", "real", "reel", "price", "timestamp", "date", "datetime", "time", "duration",
  "text", "html", "address", "file", "audio", "video", "photo",
  "color", "stepper", "note",
];

// Searchable parts of one field value, by its attribute type. A type outside
// these lists is not searched: whether unknown types should be is an open
// product question, the historical behaviour (ignored) is kept.
const searchValuesOf = (type, value) => {
  if (NOT_SEARCHED.includes(type)) return [];
  if (MULTI_VALUED.includes(type)) return isNil(value) ? [] : castArray(value);
  if (type === "pricecy" || type === "pricey") {
    // Dolibarr stores "amount:currency": searchable by amount and by both.
    if (isNil(value)) return [];
    const [amount, currency] = isString(value) ? value.split(":") : castArray(value);
    return [amount, `${amount}${currency ?? ""}`];
  }
  if (SINGLE_VALUED.includes(type)) return [value];
  return [];
};

// searchall follows Dolibarr: 0 / false / "0" leave the field out of the
// global search, absent means searchable.
const isSearchable = (attribute) => isNil(attribute.searchall) || Boolean(globalThis.Number(attribute.searchall));

export const useFilter = (attributes) => {

  const setFiltersForSearchBar = (listItem) => {
    const values = [];
    Object.entries(listItem ?? {}).forEach(([key, value]) => {
      const attribute = attributes?.[key];
      if (!attribute || !isSearchable(attribute)) return;
      values.push(...searchValuesOf(attribute.type, value));
    });
    // A null field (or a null part of one) has nothing to match.
    return values.filter((value) => !isNil(value)).map((value) => cleanForComparison(value));
  }

  const searchBarFilter = (list, searchBarValue, filteredValue) => {
    const filteredSearchBarValue = cleanForComparison(searchBarValue);
    if (!filteredValue) return list;
    return list.filter((item) => {
      return setFiltersForSearchBar(item).some((attribute) => {
        return attribute ? attribute.includes(filteredSearchBarValue) : false;
      });
    });
  };

  const smartFiltersStates = Object.fromEntries(Object.entries(attributes ?? {}).map(([key, attribute]) => [key, { inclusive: null, exclusive: null }]));

  const matchesInclusiveFilter = (attribute, filter) => {
    if (filter.interval) {
      const { min, max } = filter.interval;
      return ((!min || attribute >= min) && (!max || attribute <= max));
    } else if (isArray(filter.value)) {
      return filter.strict
        ? filter.value.length === attribute.length && filter.value.every(val => attribute.includes(val))
        // filter.value.sort().every((val, index) => val === attribute.sort()[index]); Si l'ordre importe
        : filter.value.every(val => attribute.includes(val));
    } else {
      const filterCleanedValue = cleanForComparison(filter.value);
      const attributeCleanedValue = cleanForComparison(attribute);
      return !("strict" in filter) || filter.strict
        ? attributeCleanedValue === filterCleanedValue
        : attributeCleanedValue.includes(filterCleanedValue);
    }
  };

  const matchesExclusiveFilter = (attribute, filter) => {
      if (filter.interval) {
        const { min, max } = filter.interval;
        return ((min ? attribute < min : true) && (max ? attribute > max : true));
      } else if (isArray(filter.value)) {
        return filter.strict
          ? filter.value.length !== attribute.length || filter.value.some(val => !attribute.includes(val))
          : filter.value.some(val => !attribute.includes(val));
      } else {
        const filterCleanedValue = cleanForComparison(filter.value);
        const attributeCleanedValue = cleanForComparison(attribute);
        return !("strict" in filter) || filter.strict
          ? attributeCleanedValue !== filterCleanedValue
          : !attributeCleanedValue.includes(filterCleanedValue);
      }
    };

  const smartFilters = (list, filters) => {
    return list.filter((item) => {
      return Object.entries(filters).every(([key, filter]) => {
        const attribute = item[key];
        const { inclusive, exclusive } = filter;
        const isIncluded = inclusive ? matchesInclusiveFilter(attribute, inclusive) : true;
        const isNotExcluded = exclusive ? matchesExclusiveFilter(attribute, exclusive) : true;
        return isIncluded && isNotExcluded;
      });
    });
  };
    // interval => nombre et date|temps
  // can be strict => nombre, string, multiCheckbox, selecteMultiple, array
      
  return { searchBarFilter, smartFilters, smartFiltersStates };
}