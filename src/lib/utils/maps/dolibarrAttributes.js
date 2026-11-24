// Dolibarr field type (extrafield or $fields "type") -> smartcommon field type.
// Keys are Dolibarr type names and must stay as Dolibarr spells them.
export const COMPONENTS_MAP = {
    boolean      : "boolean" ,       // return(boolean:boolean)
    checkbox     : "checkbox", // return([option1, ...])
    select       : "select",   // return("select")
    radio        : "radio",   // return("radio")
    chkbxlst     : "MultiCheckbox", // return([option1, ...])
    sellist      : "MultiSelect", // return([option1, ...])
    varchar      : "varchar",        // return("varchar") | type => varchar(max)
    mail         : "email",          // return("mail")
    password     : "password",       // return(!)
    phone        : "phone",          // return(phone:number)
    url          : "url",            // return("url")
    ip           : "ip",             // return("ip")
    link         : "link",           // return({ id, object }) | link to an object
    timestamp    : "timestamp",      // return(timestamp:number)
    date         : "date",           // return(timestamp:number)
    datetime     : "datetime",       // return(timestamp:number)
    integer      : "integer",        // return(integer:number)
    stock        : "stock",          // return(stock:number)
    real         : "float",          // return(real:number(float))
    price        : "price",          // return(price:number(float))
    pricecy      : "priceCurrency",  // return("price:currency")
    stars        : "rating",         // return(rating:number)
    duration     : "duration",       // return(duration(seconds):number)
    double       : "double",         // return(double:number(float)) | type => double(before, after)
    text         : "text",           // return("text")
    html         : "html",           // return("html")
    point        : "gpsPoints",      // return([longitude, latitude])
    multipts     : "multigps", // return([[longitude, latitude], [...]])
    icon         : "icon",           // return("fa fa-user fa-xl")

    // No Dolibarr counterpart: smartcommon-only field types, until Dolibarr
    // provides a matching field type.
    range        : "range",
    array        : "array",
    time         : "time",
    color        : "color",
    address      : "address",
    files        : "files",
    audios       : "audios",
    videos       : "videos",
    photos       : "photos",
    signature    : "signature",
    drawing      : "drawing",
};
