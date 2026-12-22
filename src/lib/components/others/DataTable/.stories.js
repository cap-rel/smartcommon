import { fn } from 'storybook/test';

import { DataTable } from './';

import * as variants from "./variants";

export default {
  title: 'Components/Others/DataTable',
  component: DataTable,
  parameters: {
    docs: {
      codePanel: true
    },
    layout: 'centered',
  },
  tags: ["Others"],
  argTypes: {
    id: {
      control: false,
      table: { category: 'Main' },
    },
    variant: {
      control: "inline-check",
      options: Object.keys(variants),
      table: { category: 'Main' },
    },
  },
  args: {},
};

import {
  Default as Def,
  ColumnFilters as Filters,
  ServerFilters as Server,
  GroupsAndTotals as Groups,
  CardFilters as Cards,
  MonthlyColumns as Monthly,
} from "./stories";

export const Default = { ...Def, tags: ["!dev"] };

export const ColumnFilters = { ...Filters, tags: ["!dev"] };

export const ServerFilters = { ...Server, tags: ["!dev"] };

export const GroupsAndTotals = { ...Groups, tags: ["!dev"] };

export const CardFilters = { ...Cards, tags: ["!dev"] };

export const MonthlyColumns = { ...Monthly, tags: ["!dev"] };

export { DataTable } from "./stories";
