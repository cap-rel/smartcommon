// English locale bundle.
//
// This file is the SOURCE OF TRUTH: it imports the DEFAULT_LABELS exported
// by each component's props.js (or labels.js for service modules) and
// reshapes them into a single object keyed by component name. All other
// locale files (fr, de, es, it, pl, nl, pt) MUST mirror this shape:
// same keys, same function signatures, same number of arguments.
//
// Consumer usage:
//   import { locales } from "@cap-rel/smartcommon";
//   <PhotosUploader labels={locales.en.PhotosUploader} />

import { DEFAULT_LABELS as PhotosUploader } from "lib/components/form/PhotosUploader/props";
import { DEFAULT_LABELS as AnnotatedPhotosUploader } from "lib/components/form/AnnotatedPhotosUploader/props";
import { DEFAULT_LABELS as VideosUploader } from "lib/components/form/VideosUploader/props";
import { DEFAULT_LABELS as AudiosUploader } from "lib/components/form/AudiosUploader/props";
import { DEFAULT_LABELS as FilesUploader } from "lib/components/form/FilesUploader/props";
import { DEFAULT_LABELS as SignaturePad } from "lib/components/form/SignaturePad/props";
import { DEFAULT_LABELS as BooleanLabels } from "lib/components/form/Boolean/props";
import { DEFAULT_LABELS as Checker } from "lib/components/form/Checker/props";
import { DEFAULT_LABELS as RadioBar } from "lib/components/form/RadioBar/props";
import { DEFAULT_LABELS as Select } from "lib/components/form/Select/props";
import { DEFAULT_LABELS as Gps } from "lib/components/form/Gps/props";
import { DEFAULT_LABELS as PlainCalendar } from "lib/components/form/PlainCalendar/props";
import { DEFAULT_LABELS as NumericPad } from "lib/components/form/NumericPad/props";
import { DEFAULT_LABELS as PinPad } from "lib/components/form/PinPad/props";
import { DEFAULT_LABELS as MapLabels } from "lib/components/others/Map/props";
import { DEFAULT_LABELS as Stepper } from "lib/components/others/Stepper/props";
import { DEFAULT_LABELS as ProductCategoryBrowser } from "lib/components/others/ProductCategoryBrowser/props";
import { DEFAULT_LABELS as PhotoAnnotator } from "lib/components/others/PhotoAnnotator/props";
import { DEFAULT_LABELS as PhotoEditor } from "lib/components/others/PhotoEditor/props";
import { DEFAULT_LABELS as LoginComponent } from "lib/components/others/LoginComponent/props";
import { DEFAULT_LABELS as DevicePicker } from "lib/components/others/DevicePicker/props";
import { DEFAULT_LABELS as DeviceIdentificationComponent } from "lib/components/others/DeviceIdentificationComponent/props";
import { DEFAULT_LABELS as DataTable } from "lib/components/others/DataTable/props";
import { DEFAULT_LABELS as BarcodeScanner } from "lib/components/others/BarcodeScanner/props";
import { DEFAULT_LABELS as FramedCamera } from "lib/components/others/FramedCamera/props";
import { DEFAULT_LABELS as AboutModal } from "lib/components/others/AboutModal/props";
import { DEFAULT_LABELS as NotificationToggle } from "lib/components/others/NotificationToggle/props";
import { DEFAULT_LABELS as Files } from "lib/components/formats/Files/props";
import { DEFAULT_LABELS as Input } from "lib/components/form/Input/props";
import { DEFAULT_LABELS as Textarea } from "lib/components/form/Textarea/props";
import { DEFAULT_LABELS as Editor } from "lib/components/form/Editor/props";
import { DEFAULT_LABELS as Rater } from "lib/components/form/Rater/props";
import { DEFAULT_LABELS as Range } from "lib/components/form/Range/props";
import { DEFAULT_LABELS as Timer } from "lib/components/form/Timer/props";
import { DEFAULT_LABELS as SearchableSelect } from "lib/components/form/SearchableSelect/props";
import { DEFAULT_LABELS as ColorPicker } from "lib/components/form/ColorPicker/props";
import { DEFAULT_LABELS as AddressInput } from "lib/components/form/AddressInput/props";
import { DEFAULT_LABELS as ArrayLabels } from "lib/components/form/Array/props";
import { DEFAULT_LABELS as List } from "lib/components/main/List/props";
import { DEFAULT_LABELS as Page } from "lib/components/main/Page/props";
import { DEFAULT_LABELS as Popup } from "lib/components/main/Popup/props";
import { DEFAULT_LABELS as Modal } from "lib/components/others/Modal/props";
import { DEFAULT_LABELS as ContextMenu } from "lib/components/others/ContextMenu/props";
import { DEFAULT_LABELS as UpdatePrompt } from "lib/components/app/UpdatePrompt/props";
import { DEFAULT_LABELS as DeviceNoticesPrompt } from "lib/components/app/DeviceNoticesPrompt/props";
import { DEFAULT_LABELS as InstallPrompt } from "lib/components/app/InstallPrompt/props";
import { DEFAULT_LABELS as ConfirmProvider } from "lib/components/app/ConfirmProvider/props";
import { DEFAULT_LABELS as ViewportProvider } from "lib/components/app/ViewportProvider/props";
import { DEFAULT_LABELS as Print } from "lib/print/labels";
import { DEFAULT_LABELS as ConflictResolver } from "lib/sync/conflictResolverLabels";
import { DEFAULT_LABELS as ErrorBoundary } from "lib/components/app/ErrorBoundary/props";
import { DEFAULT_LABELS as Sidebar } from "lib/components/navigation/Sidebar/props";
import { DEFAULT_LABELS as UserMenu } from "lib/components/navigation/UserMenu/props";
import { DEFAULT_LABELS as DesktopHeader } from "lib/components/navigation/DesktopHeader/props";
import { DEFAULT_LABELS as DesktopSidebar } from "lib/components/navigation/DesktopSidebar/props";
import { DEFAULT_LABELS as Feedback } from "lib/components/others/Feedback/props";
import { DEFAULT_LABELS as Calculator } from "lib/components/others/Calculator/props";
import { DEFAULT_LABELS as EventAgenda } from "lib/components/others/EventAgenda/props";
import { DEFAULT_LABELS as EventCalendar } from "lib/components/others/EventCalendar/props";
import { DEFAULT_LABELS as MiniCalendar } from "lib/components/others/MiniCalendar/props";
import { DEFAULT_LABELS as TrendChart } from "lib/components/others/TrendChart/props";
import { DEFAULT_LABELS as LogoutConfirm } from "lib/logout/labels";

export const en = {
    PhotosUploader,
    AnnotatedPhotosUploader,
    VideosUploader,
    AudiosUploader,
    FilesUploader,
    SignaturePad,
    Boolean: BooleanLabels,
    Checker,
    RadioBar,
    Select,
    Gps,
    PlainCalendar,
    NumericPad,
    PinPad,
    Map: MapLabels,
    Stepper,
    ProductCategoryBrowser,
    PhotoAnnotator,
    PhotoEditor,
    LoginComponent,
    DevicePicker,
    DeviceIdentificationComponent,
    DataTable,
    BarcodeScanner,
    FramedCamera,
    AboutModal,
    NotificationToggle,
    Files,
    Input,
    Textarea,
    Editor,
    Rater,
    Range,
    Timer,
    SearchableSelect,
    ColorPicker,
    AddressInput,
    Array: ArrayLabels,
    List,
    Page,
    Popup,
    Modal,
    ContextMenu,
    UpdatePrompt,
    DeviceNoticesPrompt,
    InstallPrompt,
    ConfirmProvider,
    ViewportProvider,
    Print,
    ConflictResolver,
    ErrorBoundary,
    Sidebar,
    UserMenu,
    DesktopHeader,
    DesktopSidebar,
    Feedback,
    Calculator,
    EventAgenda,
    EventCalendar,
    MiniCalendar,
    TrendChart,
    LogoutConfirm,
};

export default en;
