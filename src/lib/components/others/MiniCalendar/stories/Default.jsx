import { setDefaultStory } from "../../../../../storybook";

import { MiniCalendar } from "../";

// Today, the days around it marked, the week of today tinted
const today = new Date();
const dayOf = (offset) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset);
const monday = dayOf(-((today.getDay() + 6) % 7));

export const Default = {
  ...setDefaultStory({
    args: {
      id: "mini-calendar",
      markedDates: [dayOf(-3), dayOf(0), dayOf(1), dayOf(4), dayOf(9)],
      range: { start: monday, end: new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 7) },
      swipeable: true,
    },
    code: `
      import { MiniCalendar, locales } from "@cap-rel/smartcommon";

      <MiniCalendar
        date={day}
        markedDates={appointments.map(a => a.start)}
        range={shownDays}
        swipeable={isMobile}
        hideArrows={isMobile}
        labels={locales.fr.MiniCalendar}
        onDateChange={(date) => setDay(date)}
      />
    `,
  }),
  render: (args) => (
    <div className="w-72">
      <MiniCalendar {...args} />
    </div>
  ),
};
