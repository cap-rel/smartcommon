// The chart on the surface it is drawn for (bg-soft-bg, the colour of a
// Block), as wide as the story asks.
export const TrendChartFrame = ({ className = "", children }) => (
  <div className={`bg-soft-bg p-app-base ${className}`}>
    {children}
  </div>
);
