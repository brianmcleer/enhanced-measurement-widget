/* eslint-disable eslint-comments/no-unlimited-disable -- intentional file-wide disable */
/* eslint-disable */
/** @jsx jsx */
/** @jsxFrag React.Fragment */
import { React, jsx, WidgetState as JimuWidgetState, DataSourceManager, DataActionManager, DataLevel, DataSourceTypes, Immutable, getAppStore } from 'jimu-core';
import type { AllWidgetProps, DataRecordSet } from 'jimu-core';
import { JimuMapViewComponent, loadArcGISJSAPIModules } from 'jimu-arcgis';
import type { JimuMapView } from 'jimu-arcgis';
import * as turf from '@turf/turf';
import jsPDF from 'jspdf';
import { Button } from 'jimu-ui';
import { CalciteIcon } from 'calcite-components';
import HelpPopup from './components/HelpPopup';
import FirstRunHint from './components/FirstRunHint';
import ElevationProfile from './components/ElevationProfile';
import { buildHelpSections } from './helpSections';
import type { HelpFeatures } from './helpSections';
import defaultMessages from './translations/default';
import { beacon } from '../shared/beacon';
import type { BeaconHandle } from '../shared/beacon';
import './style.css';
import { __locale, __setIntl, __t, __tc } from './i18n-t'
import __enMessages from './translations/default'
import { projectedToLonLat, canProjectToLonLat } from './pureProjection'
import { terrainEnabled, elevationUrl, gradeLimit, pathOf, samplePositions, terrainStats, groundRatio, pathSignature, buildProfile, profileGrades, slopeDegrees, elevationUnit, positionAlong, profileCsv } from './terrain'
import type { TerrainStats, ProfilePoint } from './terrain'

// Dropdown Menu Components (shadcn/ui style) - WCAG 2.1 AA Accessible
const DropdownMenuSeparator = () => (
    <div
        role="separator"
        aria-orientation="horizontal"
        style={{
            height: '1px',
            backgroundColor: '#e5e7eb',
            margin: '0.25rem 0'
        }}
    />
);

interface DropdownMenuProps {
    children: React.ReactNode;
}

const DropdownMenu: React.FC<DropdownMenuProps> = ({ children }) => (
    <div className="dropdown-menu-root">{children}</div>
);

interface DropdownMenuTriggerProps {
    className?: string;
    children: React.ReactNode;
    isOpen?: boolean;
    onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
    disabled?: boolean;
    title?: string;
    style?: React.CSSProperties;
    'aria-label'?: string;
    id?: string;
}

const DropdownMenuTrigger = React.forwardRef<HTMLButtonElement, DropdownMenuTriggerProps>(
    ({ className = "", children, isOpen, style, title, 'aria-label': ariaLabel, id, ...props }, ref) => (
        <button
            ref={ref}
            id={id}
            className={`dropdown-trigger ${className}`}
            aria-haspopup="menu"
            aria-expanded={isOpen || false}
            aria-label={ariaLabel || title}
            title={title}
            style={{
                backgroundColor: isOpen ? '#f3f4f6' : 'transparent',
                borderColor: isOpen ? '#d1d5db' : 'transparent',
                ...style
            }}
            {...props}
        >
            {children}
        </button>
    )
);

interface DropdownMenuContentProps {
    className?: string;
    children: React.ReactNode;
    triggerRef?: HTMLElement;
    'aria-labelledby'?: string;
}

const DropdownMenuContent = React.forwardRef<HTMLDivElement, DropdownMenuContentProps>(
    ({ className = "", children, triggerRef, 'aria-labelledby': ariaLabelledby, ...props }, ref) => {
        const [position, setPosition] = React.useState({ top: 0, right: 0 });
        const menuRef = React.useRef<HTMLDivElement>(null);

        React.useEffect(() => {
            if (triggerRef) {
                const rect = triggerRef.getBoundingClientRect();
                setPosition({
                    top: rect.bottom + 4,
                    right: window.innerWidth - rect.right
                });
            }
        }, [triggerRef]);

        // Focus trap and keyboard navigation
        React.useEffect(() => {
            const menu = menuRef.current;
            if (!menu) return;

            const focusableItems = menu.querySelectorAll('[role="menuitem"]:not([disabled])') as NodeListOf<HTMLElement>;
            if (focusableItems.length > 0) {
                focusableItems[0].focus();
            }

            const handleKeyDown = (e: KeyboardEvent) => {
                const items: HTMLElement[] = Array.from(focusableItems);
                const currentIndex = items.findIndex(item => item === document.activeElement);

                switch (e.key) {
                    case 'ArrowDown':
                        e.preventDefault();
                        const nextIndex = currentIndex < items.length - 1 ? currentIndex + 1 : 0;
                        items[nextIndex]?.focus();
                        break;
                    case 'ArrowUp':
                        e.preventDefault();
                        const prevIndex = currentIndex > 0 ? currentIndex - 1 : items.length - 1;
                        items[prevIndex]?.focus();
                        break;
                    case 'Home':
                        e.preventDefault();
                        items[0]?.focus();
                        break;
                    case 'End':
                        e.preventDefault();
                        items[items.length - 1]?.focus();
                        break;
                    case 'Escape':
                        e.preventDefault();
                        triggerRef?.focus();
                        break;
                }
            };

            menu.addEventListener('keydown', handleKeyDown);
            return () => {
                menu.removeEventListener('keydown', handleKeyDown);
                // Restore focus to the trigger when the menu unmounts (e.g. after item click).
                // Only if focus has fallen back to body — don't steal focus from anywhere intentional.
                if (triggerRef && (document.activeElement === document.body || document.activeElement === null)) {
                    try { triggerRef.focus(); } catch (_) { /* trigger may have unmounted */ }
                }
            };
        }, [triggerRef]);

        return (
            <div
                ref={(node) => {
                    menuRef.current = node;
                    if (typeof ref === 'function') ref(node);
                    else if (ref) ref.current = node;
                }}
                role="menu"
                aria-labelledby={ariaLabelledby}
                aria-orientation="vertical"
                className={`dropdown-content ${className}`}
                style={{
                    position: 'fixed',
                    top: `${position.top}px`,
                    right: `${position.right}px`,
                    zIndex: 99999,
                    minWidth: '10rem',
                    backgroundColor: 'white',
                    border: '1px solid #e5e7eb',
                    borderRadius: '0.5rem',
                    boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)',
                    padding: '0.5rem',
                    animation: 'dropdown-in 0.15s ease-out'
                }}
                {...props}
            >
                <style>
                    {`
                    @keyframes dropdown-in {
                        from {
                            opacity: 0;
                            transform: scale(0.95) translateY(-4px);
                        }
                        to {
                            opacity: 1;
                            transform: scale(1) translateY(0);
                        }
                    }
                    @media (prefers-reduced-motion: reduce) {
                        @keyframes dropdown-in {
                            from { opacity: 1; transform: none; }
                            to { opacity: 1; transform: none; }
                        }
                    }
                `}
                </style>
                {children}
            </div>
        );
    }
);

interface DropdownMenuItemProps {
    className?: string;
    children: React.ReactNode;
    onClick?: () => void;
    disabled?: boolean;
}

const DropdownMenuItem = React.forwardRef<HTMLButtonElement, DropdownMenuItemProps>(
    ({ className = "", children, disabled, ...props }, ref) => (
        <button
            ref={ref}
            role="menuitem"
            tabIndex={disabled ? -1 : 0}
            aria-disabled={disabled}
            className={`dropdown-item ${className}`}
            style={{
                display: 'flex',
                width: '100%',
                alignItems: 'center',
                borderRadius: '0.25rem',
                padding: '0.5rem 0.75rem',
                fontSize: '0.875rem',
                fontWeight: '500',
                backgroundColor: 'transparent',
                border: 'none',
                cursor: disabled ? 'not-allowed' : 'pointer',
                textAlign: 'left',
                color: disabled ? '#9ca3af' : '#374151',
                transition: 'all 0.15s ease-in-out',
                gap: '0.5rem',
                opacity: disabled ? 0.5 : 1
            }}
            onMouseEnter={(e) => {
                if (!disabled) {
                    const target = e.target as HTMLButtonElement;
                    target.style.backgroundColor = '#f3f4f6';
                    target.style.color = '#1f2937';
                }
            }}
            onMouseLeave={(e) => {
                if (!disabled) {
                    const target = e.target as HTMLButtonElement;
                    target.style.backgroundColor = 'transparent';
                    target.style.color = '#374151';
                }
            }}
            {...props}
        >
            {children}
        </button>
    )
);

interface HistoryAction {
    type: 'ADD' | 'DELETE' | 'MODIFY';
    measurement: MeasurementRecord;
    previousMeasurement?: MeasurementRecord; // For MODIFY actions
}

interface WidgetState {
    jimuMapView: JimuMapView;
    measurements: MeasurementRecord[];
    currentTool: 'point' | 'distance' | 'freehand-polyline' | 'rectangle' | 'area' | 'freehand-polygon' | 'circle' | 'triangle' | 'edit' | null;
    editingMeasurementId: string | null;
    expandedMeasurements: Set<string>;
    sketchWidget: any;
    modulesLoaded: boolean;
    moduleLoadError: string | null;
    currentLinearUnit: string;
    currentAreaUnit: string;
    coordinateDisplayMode: 'webmercator' | 'input';
    coordinateFormat: 'decimal' | 'dms' | 'ddm';
    showStatistics: boolean;
    showDisplayOptions: boolean;
    showUnits: boolean;
    showSegmentLabels: boolean;
    showTooltips: boolean;
    enableSnapping: boolean;
    liveMeasurement: { value: string; type: string } | null;
    liveLabelGraphic: any | null;
    exportAllDropdownOpen: boolean;
    exportDropdownOpen: { [key: string]: boolean };
    overflowDropdownOpen: { [key: string]: boolean };
    showClearAllDialog: boolean;
    showImportSuccessDialog: boolean;
    printReadyLabels: boolean;
    offsetSegmentLabels: boolean;
    importSuccessMessage: string;
    importErrorMessage: string;
    showImportErrorDialog: boolean;
    trianglePoints: any[];
    undoStack: HistoryAction[];
    redoStack: HistoryAction[];
    /** UI-only: which measurement is being inline-renamed and the temp value */
    renamingMeasurementId: string | null;
    renamingValue: string;
    /** UI-only: which measurement's color picker popover is open */
    colorPickerForId: string | null;
    /** Transient toast for undoable actions (delete) */
    undoToast: { message: string; action: HistoryAction | null; bulkCount?: number } | null;
    /** Short status message (for example after sending a measurement to Near Me) */
    noticeToast: string | null;
    /** Filter text typed in the measurements list */
    measurementFilter: string;
    /** How many measurements to render (paged list for perf with large counts) */
    visibleMeasurementCount: number;
    /** Whether the keyboard-shortcuts help popover is open */
    showShortcutsHelp: boolean;
    /** Whether a heavy PDF export is in progress (shows a non-blocking spinner) */
    isExportingPDF: boolean;
    /** PDF export options dialog visibility */
    showPDFExportDialog: boolean;
    /** Pending PDF export target — either a single measurement or 'all' */
    pendingPDFExport: { kind: 'one' | 'all'; measurement?: MeasurementRecord } | null;
    /** When non-null, the list is replaced by a full-pane detail view for this measurement. */
    detailViewMeasurementId: string | null;
    /** Captured scroll position of the list so we can restore it on exiting detail view. */
    listScrollTop: number;
    /** Number of measurements found in localStorage from a prior session, or null when no banner should show. */
    restoreBannerCount: number | null;
    /** Multi-select mode: cards show checkboxes and bulk actions replace the header. */
    selectMode: boolean;
    /** IDs currently checked while in select mode. */
    selectedIds: Set<string>;
    /** List sort order. */
    sortOrder: 'newest' | 'oldest' | 'name' | 'type';
    /** Detail-stat key that was just copied to clipboard, for the transient "Copied" flash. */
    copiedStatKey: string | null;
    /** Whether the in-widget help guide is open. */
    helpOpen: boolean;
    /** Whether the first-run hint banner shows (until dismissed once per browser, per widget id). */
    showFirstRunHint: boolean;
    /** Segment row kept highlighted on the map by a click, as `<measurementId>|<index>`, or null. */
    pinnedSegmentKey: string | null;
    /** Terrain figures per measurement id (Terrain setting). `sig` ties them to the shape they were worked out for. */
    terrain: { [id: string]: { status: 'loading' | 'error' | 'done'; sig: string; stats?: TerrainStats; profile?: ProfilePoint[]; grades?: number[] } };
}

interface MeasurementRecord {
    id: string;
    type: 'point' | 'distance' | 'area' | 'circle' | 'triangle';
    timestamp: Date;
    segments: SegmentRecord[];
    totalDistance?: number;
    totalArea?: number;
    perimeter?: number;
    radius?: number;
    sideLength?: number;
    coordinates?: {
        x: number;
        y: number;
        lat: number;
        lon: number;
        spatialReference?: any;
    };
    linearUnit: string;
    areaUnit: string;
    label: string;
    geometry: any;
    geojson: any;
    graphic: any;
    color: string;
}

interface SegmentRecord {
    id: string;
    distance: number;
    startPoint: { x: number; y: number; lat: number; lon: number };
    endPoint: { x: number; y: number; lat: number; lon: number };
    label: string;
    spatialReference?: any;
}

// EB 1.21 type-only fix: the 1.21 types may not surface builder-injected props
// (e.g. id). Intersection restores them at the type level only.
type WidgetProps = AllWidgetProps<any> & {
    id: string;
    useMapWidgetIds?: string[] | any;
};

export default class EnhancedMeasurement extends React.PureComponent<WidgetProps, WidgetState> {
    // EB 1.21 editor fallback: some Visual Studio TypeScript services cannot resolve
    // React's class typings through pnpm layouts, which makes every this.props /
    // this.state / this.setState reference error. These `declare` members restate the
    // inherited types explicitly. `declare` emits no JavaScript, so runtime behavior
    // is untouched, and when React's types do resolve these are compatible
    // redeclarations that change nothing.
    declare props: Readonly<WidgetProps>;
    declare state: Readonly<WidgetState>;
    declare setState: <K extends keyof WidgetState>(
        state: ((prevState: Readonly<WidgetState>, props: Readonly<WidgetProps>) => Pick<WidgetState, K> | WidgetState | null) | Pick<WidgetState, K> | WidgetState | null,
        callback?: () => void
    ) => void;
    declare forceUpdate: (callback?: () => void) => void;

    private beacon: BeaconHandle | null = null;
    /** Terrain setting: the elevation request in flight, and the elevation layer kept between requests. */
    private terrainAbort: AbortController | null = null;
    private terrainLayer: { url: string; layer: any } | null = null;
    private Sketch: any = null;
    private GraphicsLayer: any = null;
    private Graphic: any = null;
    private Point: any = null;
    private Polyline: any = null;
    private Polygon: any = null;
    private TextSymbol: any = null;
    private SimpleLineSymbol: any = null;
    private SimpleFillSymbol: any = null;
    private SimpleMarkerSymbol: any = null;
    private webMercatorUtils: any = null;
    private projection: any = null;
    private SpatialReference: any = null;
    /** Geometry operators (Maps SDK 4.32+ replacement for geometryEngine). Each slot is
     *  (geometry, options) => number, or missing when that operator could not load. */
    private geomOps: {
        geodeticLength?: (g: any, o?: any) => number;
        geodeticArea?: (g: any, o?: any) => number;
        planarLength?: (g: any, o?: any) => number;
        planarArea?: (g: any, o?: any) => number;
    } = {};
    private FeatureSnappingLayerSource: any = null;

    private sketchLayer: any = null;
    private labelLayer: any = null;
    private measurementCount: number = 0;
    private fileInputRef: HTMLInputElement | null = null;
    private colorPalette: string[] = [];
    private exportAllTriggerRef: HTMLElement | null = null;
    private triangleClickHandler: any = null;
    private triangleGraphicsLayer: any = null;
    private keydownHandler: any = null;
    private keyupHandler: any = null;
    private trianglePreviewGraphics: any[] = [];
    private widgetContainerRef: HTMLDivElement | null = null;
    private resizeObserver: ResizeObserver | null = null;
    /** Track mounted state so async callbacks (module loads, file reads, Esri callbacks) can avoid calling setState after unmount. */
    private _isMounted: boolean = false;
    private popupRestore: (() => void) | null = null;
    /** Sketch handler refs we keep for explicit removal when switching map views (instead of leaking on the old SketchViewModel). */
    private sketchHandlers: any[] = [];
    /** Temporary layer that draws the highlighted segment (hover or click in the detail list). */
    private highlightLayer: any = null;
    /** Small lat/long readout that follows the cursor while a draw tool is active (see updateCoordinateReadout). */
    private coordReadout: HTMLDivElement | null = null;
    /** Cancels the previous map navigation when a new one starts, and all of them on unmount. */
    private navAbort: AbortController | null = null;
    /** Refs map keyed by measurement id — replaces leaky `this[`exportTrigger_${id}`]` properties so we can clean up on delete. */
    private exportTriggerRefs: Map<string, HTMLElement | null> = new Map();
    private overflowTriggerRefs: Map<string, HTMLElement | null> = new Map();
    /** Cached statistics + invalidation token so getStatistics() is O(1) per render after the first compute. */
    private _statsCache: { token: any; value: any } | null = null;
    /** Pending undo-delete toast timer so it can be cancelled if a new delete happens or the user clicks Undo. */
    private deleteToastTimer: any = null;
    private noticeToastTimer: any = null;
    /** Measurement whose vertex edit was started from its menu; editing ends when that edit is finished. */
    private editMenuTargetId: string | null = null;
    /** Measurement last sent to Near Me; Near Me is updated when this measurement changes. */
    private nearMeLinkedId: string | null = null;
    private nearMeLinkedShape: string = '';
    /** Ref to the scrollable list container so we can capture/restore scrollTop when drilling in/out of detail view. */
    private listScrollRef: HTMLDivElement | null = null;
    /** Debounce timer for localStorage persistence. */
    private persistTimer: any = null;
    /** Timer for the transient "Copied" flash in the detail view. */
    private copiedFlashTimer: any = null;

    constructor(props) {
        super(props);

        // Initialize color palette from config
        this.updateColorPalette(props.config);

        // Get initial settings from config
        const config = props.config || {};

        this.state = {
            jimuMapView: null,
            measurements: [],
            currentTool: null,
            editingMeasurementId: null,
            expandedMeasurements: new Set(),
            sketchWidget: null,
            modulesLoaded: false,
            moduleLoadError: null,
            currentLinearUnit: config.defaultLinearUnit || 'miles',
            currentAreaUnit: config.defaultAreaUnit || 'acres',
            coordinateDisplayMode: 'webmercator',
            coordinateFormat: config.coordinateFormat || 'decimal',
            showStatistics: config.defaultStatisticsState === true,
            showDisplayOptions: config.defaultDisplayOptionsState === true,
            showUnits: config.defaultUnitsState === true,
            showSegmentLabels: config.defaultSegmentLabelsState !== undefined ? config.defaultSegmentLabelsState : true,
            enableSnapping: config.defaultSnappingState === true,
            showTooltips: config.defaultTooltipsState !== undefined ? config.defaultTooltipsState : true,
            liveMeasurement: null,
            liveLabelGraphic: null,
            exportAllDropdownOpen: false,
            exportDropdownOpen: {},
            overflowDropdownOpen: {},
            showClearAllDialog: false,
            showImportSuccessDialog: false,
            showImportErrorDialog: false,
            importSuccessMessage: '',
            importErrorMessage: '',
            printReadyLabels: false,
            offsetSegmentLabels: config.offsetSegmentLabels !== false,
            trianglePoints: [],
            undoStack: [],
            redoStack: [],
            renamingMeasurementId: null,
            renamingValue: '',
            colorPickerForId: null,
            undoToast: null,
            noticeToast: null,
            measurementFilter: '',
            visibleMeasurementCount: 50,
            showShortcutsHelp: false,
            isExportingPDF: false,
            showPDFExportDialog: false,
            pendingPDFExport: null,
            detailViewMeasurementId: null,
            listScrollTop: 0,
            restoreBannerCount: null,
            selectMode: false,
            selectedIds: new Set(),
            sortOrder: 'newest',
            copiedStatKey: null,
            terrain: {},
            helpOpen: false,
            showFirstRunHint: false,
            pinnedSegmentKey: null
        };
    }

    updateColorPalette(config: any) {
        const useColorPalette = config?.useColorPalette !== false;

        if (useColorPalette) {
            // Use color palette array if available
            if (config?.colorPalette && Array.isArray(config.colorPalette)) {
                this.colorPalette = config.colorPalette;
            } else {
                // Fallback to individual properties or defaults
                this.colorPalette = [
                    config?.colorPalette1 || '#3b82f6',
                    config?.colorPalette2 || '#ef4444',
                    config?.colorPalette3 || '#10b981',
                    config?.colorPalette4 || '#f59e0b',
                    config?.colorPalette5 || '#8b5cf6',
                    config?.colorPalette6 || '#ec4899',
                    config?.colorPalette7 || '#14b8a6',
                    config?.colorPalette8 || '#f97316',
                    config?.colorPalette9 || '#6366f1',
                    config?.colorPalette10 || '#84cc16'
                ];
            }
        } else {
            const primaryColor = config?.primaryColor || '#3b82f6';
            this.colorPalette = Array(10).fill(primaryColor);
        }
    }

    componentDidUpdate(prevProps, prevState) {
        if (prevState.currentTool !== this.state.currentTool) this.hideCoordinateReadout();
        // Persist to localStorage whenever measurements change (debounced, config-gated)
        if (prevState && prevState.measurements !== this.state.measurements) {
            this.schedulePersist();
        }

        // Self-heal: if the detail view points at a measurement that no longer exists (undo, Delete key
        // on the map, tool-switch clear), drop it so the list comes back instead of a blank pane.
        if (this.state.detailViewMeasurementId &&
            !this.state.measurements.some(m => m.id === this.state.detailViewMeasurementId)) {
            this.setState({ detailViewMeasurementId: null });
        }

        // A highlighted segment belongs to one measurement's current shape. Drop it when the
        // measurements change (edit, delete, undo) or the detail view opens or closes.
        if (prevState && (prevState.measurements !== this.state.measurements ||
            prevState.detailViewMeasurementId !== this.state.detailViewMeasurementId)) {
            this.clearSegmentHighlight(true);
        }

        // Check if widget was closed - deactivate any active measurement tool
        if (prevProps.state !== this.props.state && this.props.state === JimuWidgetState.Closed) {
            if (this.state.currentTool) {
                // Cancel any active sketch operation
                if (this.state.sketchWidget) {
                    this.state.sketchWidget.cancel();
                }
                // Clear live measurement label
                this.clearLiveLabel();
                // Cleanup triangle handlers if active
                if (typeof this.cleanupTriangleHandlers === 'function') {
                    this.cleanupTriangleHandlers();
                }
                // Reset current tool state
                this.setState({
                    currentTool: null,
                    liveMeasurement: null,
                    trianglePoints: [],
                    editingMeasurementId: null
                });
            }
        }

        // Update color palette if config changed
        if (prevProps.config !== this.props.config) {
            this.updateColorPalette(this.props.config);

            const prevConfig = prevProps.config || {};
            const config = this.props.config || {};

            // Only sync these unit-related preferences from config if the *defaults
            // in config themselves changed* — never overwrite a value the user
            // has actively chosen via the in-widget dropdown.
            const syncPatch: Partial<WidgetState> = {};
            if (prevConfig.defaultLinearUnit !== config.defaultLinearUnit && this.state.currentLinearUnit === (prevConfig.defaultLinearUnit || 'miles')) {
                syncPatch.currentLinearUnit = config.defaultLinearUnit || 'miles';
            }
            if (prevConfig.defaultAreaUnit !== config.defaultAreaUnit && this.state.currentAreaUnit === (prevConfig.defaultAreaUnit || 'acres')) {
                syncPatch.currentAreaUnit = config.defaultAreaUnit || 'acres';
            }
            if (prevConfig.coordinateFormat !== config.coordinateFormat && this.state.coordinateFormat === (prevConfig.coordinateFormat || 'decimal')) {
                syncPatch.coordinateFormat = config.coordinateFormat || 'decimal';
            }
            if (Object.keys(syncPatch).length > 0) {
                this.safeSetState(syncPatch as any);
            }

            // Update sketch widget tooltips based on current toggle state
            this.applyTooltipOptions();
        }
    }

    updateSnappingConfiguration(enabled: boolean) {
        if (!this.state.sketchWidget || !this.state.jimuMapView) return;

        try {
            this.state.sketchWidget.snappingOptions = {
                enabled: enabled,
                featureEnabled: enabled,
                selfEnabled: enabled
            };

            if (enabled) {
                // Configure feature snapping with all available feature layers.
                // SnappingOptions.featureSources autocasts plain { layer, enabled } objects
                // in JSAPI 5.0, so no need to load FeatureSnappingLayerSource explicitly.
                const featureSources = [];
                const map = this.state.jimuMapView.view.map;

                map.allLayers.forEach((layer: any) => {
                    if (layer.type === 'feature' && layer !== this.sketchLayer && layer !== this.labelLayer && layer !== this.highlightLayer) {
                        featureSources.push({ layer: layer, enabled: true });
                    }
                });

                if (featureSources.length > 0) {
                    this.state.sketchWidget.snappingOptions.featureSources = featureSources;
                }
            }
        } catch (error) {
            console.error('Error updating snapping configuration:', error);
        }
    }

    async componentDidMount() {
        this.beacon = beacon.init(this.props);
        this._isMounted = true;
        await this.loadModules();
        document.addEventListener('click', this.handleDocumentClick);
        // Add click outside handler for dropdowns
        document.addEventListener('click', this.handleClickOutside);
        // Add keyboard shortcuts for undo/redo
        document.addEventListener('keydown', this.handleKeyDown);
        // Surface the restore banner if a saved session exists (config-gated)
        this.checkForSavedSession();
        // First-run hint shows until the user dismisses it once (or opens the guide)
        if (!this.readHintDismissed()) this.safeSetState({ showFirstRunHint: true });
    }

    // ==================== In-widget help guide (shared pattern, see WIDGETHANDOFF Section 10) ====================

    /** Translate helper for the guide. Reads defaultMessages directly (class component, no useIntl). */
    private t = (id: string, values?: Record<string, string>): string => {
        const __intl: any = (this.props as any).intl; if (__intl && typeof __intl.formatMessage === "function") { try { return __intl.formatMessage({ id, defaultMessage: (defaultMessages as any)[id] ?? id }, values) } catch (e) { } }
        let text: string = (defaultMessages as any)[id] ?? id;
        if (values) {
            Object.keys(values).forEach((k) => { text = text.split(`{${k}}`).join(values[k]); });
        }
        return text;
    };

    // ==================== Near Me: use a measurement as the search location ====================

    /** Ids of the Near Me widgets in this app. Empty when the app has none. */
    getNearMeWidgetIds(): string[] {
        try {
            const widgets = getAppStore().getState()?.appConfig?.widgets || {};
            return Object.keys(widgets).filter((id) => {
                const w = widgets[id];
                return !!w && (w.manifest?.name === 'near-me' || String(w.uri || '').indexOf('/near-me/') >= 0);
            });
        } catch (_) {
            return [];
        }
    }

    /** True when the "Set as Near Me location" menu item should be offered. */
    canSendToNearMe(): boolean {
        if ((this.props.config || {}).enableNearMeLocation === false) return false;
        return this.getNearMeWidgetIds().length > 0;
    }

    showNotice(message: string) {
        if (this.noticeToastTimer) clearTimeout(this.noticeToastTimer);
        this.safeSetState({ noticeToast: message });
        this.noticeToastTimer = setTimeout(() => {
            this.noticeToastTimer = null;
            this.safeSetState({ noticeToast: null });
        }, 6000);
    }

    /**
     * Near Me's "Set location" data action only takes records that belong to a feature layer data
     * source with a geometry type (it looks the data source up by id to read that type). Measurement
     * graphics have no data source, so this creates one small in-memory data source per geometry type,
     * the first time it is needed. They are not saved in the app config.
     */
    async getMeasurementDataSource(kind: 'point' | 'polyline' | 'polygon'): Promise<any> {
        const id = `${this.props.id}-measurement-${kind}`;
        const manager = DataSourceManager.getInstance();
        const existing = manager.getDataSource(id);
        if (existing) return existing;
        const geometryType = kind === 'point' ? 'esriGeometryPoint' : kind === 'polyline' ? 'esriGeometryPolyline' : 'esriGeometryPolygon';
        const dataSourceJson = Immutable({
            id,
            type: (DataSourceTypes && DataSourceTypes.FeatureLayer) || 'FEATURE_LAYER',
            label: this.t('nearMeDataSourceLabel'),
            geometryType,
            isDataInDataSourceInstance: true,
            schema: {
                idField: 'OBJECTID',
                fields: {
                    OBJECTID: { jimuName: 'OBJECTID', name: 'OBJECTID', alias: 'OBJECTID', type: 'NUMBER', esriType: 'esriFieldTypeOID' },
                    name: { jimuName: 'name', name: 'name', alias: 'Name', type: 'STRING', esriType: 'esriFieldTypeString' }
                }
            }
        });
        return manager.createDataSource({ id, dataSourceJson });
    }

    /**
     * Hands one measurement to the Near Me widget as its search location, through Near Me's own
     * "Set location" data action. Going through the data action manager means the builder's data
     * action settings are respected and Near Me opens itself if it sits in a widget controller.
     */
    async sendMeasurementToNearMe(measurementId: string, auto: boolean = false) {
        const measurement = this.state.measurements.find(m => m.id === measurementId);
        const geometry = measurement && ((measurement.graphic && measurement.graphic.geometry) || measurement.geometry);
        if (!measurement || !geometry || !this.Graphic) {
            if (auto && !measurement) this.nearMeLinkedId = null;
            return;
        }
        try {
            let shape = '';
            try { shape = JSON.stringify(typeof geometry.toJSON === 'function' ? geometry.toJSON() : geometry); } catch (_) { shape = ''; }
            // An edit that ended without changing the shape does not need to run Near Me again
            if (auto && shape && shape === this.nearMeLinkedShape) return;

            const kind: 'point' | 'polyline' | 'polygon' = geometry.type === 'point' ? 'point' : geometry.type === 'polyline' ? 'polyline' : 'polygon';
            const dataSource = await this.getMeasurementDataSource(kind);
            if (!dataSource) throw new Error('No data source');

            // A copy, so the record never touches the graphic that is drawn on the map
            const feature = new this.Graphic({
                geometry: typeof geometry.clone === 'function' ? geometry.clone() : geometry,
                attributes: { OBJECTID: 1, name: measurement.label }
            });
            const record = dataSource.buildRecord(feature);
            dataSource.setSourceRecords([record]);

            // Typed as DataRecordSet so 'selected' stays the literal jimu expects, not a plain string
            const dataSets: DataRecordSet[] = [{ dataSource, records: [record], name: measurement.label, label: measurement.label, type: 'selected' }];
            const level = DataLevel.Records;
            const actionManager = DataActionManager.getInstance();
            const nearMeIds = this.getNearMeWidgetIds();
            const findActions = async (): Promise<any[]> => {
                const supported = await actionManager.getSupportedActions(this.props.id, dataSets, level);
                return ((supported && supported.locate) || []).filter((a: any) => a && nearMeIds.indexOf(a.widgetId) >= 0);
            };
            let actions = await findActions();
            if (actions.length === 0) {
                // Near Me's action may not be registered yet if Near Me has never been loaded; register it and look again
                const registered = actionManager.getActions() || [];
                const missing = nearMeIds.filter(id => !registered.some((a: any) => a && a.widgetId === id));
                if (missing.length > 0) {
                    const widgets = getAppStore().getState()?.appConfig?.widgets || {};
                    await Promise.all(missing.map(id => Promise.resolve(actionManager.registerWidgetActions(widgets[id])).catch((): any => null)));
                    actions = await findActions();
                }
            }
            if (actions.length === 0) {
                if (!auto) this.showNotice(this.t('nearMeNotReady'));
                return;
            }
            if (auto) {
                // Follow-up after the shape changed: update Near Me without forcing it open again
                await actions[0].onExecute(dataSets, level, this.props.id);
                this.showNotice(this.t('nearMeUpdated', { name: measurement.label }));
            } else {
                await actionManager.executeDataAction(actions[0], dataSets, level, this.props.id);
                this.showNotice(this.t('nearMeSent', { name: measurement.label }));
                this.beacon?.action('near-me-location');
            }
            this.nearMeLinkedId = measurementId;
            this.nearMeLinkedShape = shape;
        } catch (error) {
            this.beacon?.error(error, 'near-me-location');
            console.error('Error sending measurement to Near Me:', error);
            if (!auto) this.showNotice(this.t('nearMeFailed'));
        }
    }

    /**
     * Called after a measurement's shape changes (vertex edit, segment delete, undo, redo).
     * If that measurement is the one Near Me is using, Near Me gets the new shape.
     */
    refreshNearMeLocation(measurementId: string) {
        if (!this.nearMeLinkedId || this.nearMeLinkedId !== measurementId) return;
        if (!this.canSendToNearMe()) return;
        this.sendMeasurementToNearMe(measurementId, true);
    }

    /** Storage key for the first-run hint dismissal, namespaced by widget id so two copies in one app do not share it. */
    private get firstRunHintKey(): string {
        return `enhancedMeasurement.helpHintDismissed.${this.props.id}`;
    }

    private readHintDismissed(): boolean {
        try {
            return typeof window !== 'undefined' && !!window.localStorage && window.localStorage.getItem(this.firstRunHintKey) === '1';
        } catch (_) {
            // Private browsing can throw on read; the guide is not worth breaking the widget over.
            return false;
        }
    }

    private dismissFirstRunHint = (): void => {
        try {
            if (typeof window !== 'undefined' && window.localStorage) window.localStorage.setItem(this.firstRunHintKey, '1');
        } catch (_) { /* private browsing */ }
        this.setState({ showFirstRunHint: false });
    };

    /** Opening the guide counts as answering the hint, so it dismisses the hint too. */
    private openHelp = (): void => {
        if (this.state.showFirstRunHint) this.dismissFirstRunHint();
        this.setState({ helpOpen: true });
    };

    private closeHelp = (): void => {
        this.setState({ helpOpen: false });
    };

    /**
     * Feature flags for the guide, computed with the same checks the render method uses
     * (config.x !== false), so the guide never describes a control that is not on screen.
     */
    private helpFeatures(): HelpFeatures {
        const config = this.props.config || {};
        return {
            point: config.enablePointTool !== false,
            distance: config.enableDistanceTool !== false,
            freehandLine: config.enableFreehandPolylineTool !== false,
            rectangle: config.enableRectangleTool !== false,
            area: config.enableAreaTool !== false,
            freehandArea: config.enableFreehandPolygonTool !== false,
            circle: config.enableCircleTool !== false,
            triangle: config.enableTriangleTool !== false,
            vertexEdit: config.enableVertexEditTool !== false,
            liveMeasurement: config.showLiveMeasurement !== false,
            segmentLabelsToggle: config.showSegmentLabelsToggle !== false,
            tooltipsToggle: config.showTooltipsToggle !== false,
            snappingToggle: config.showSnappingToggle !== false,
            printReady: config.showPrintReadyButton !== false,
            unitToggle: config.showUnitToggle !== false,
            coordinateModeToggle: config.showCoordinateModeToggle !== false,
            customUnits: this.getCustomLinearUnits().some(u => u.addToDropdown) || this.getCustomAreaUnits().some(u => u.addToDropdown),
            statistics: config.showStatisticsToggle !== false,
            exportButton: config.showExportButton !== false,
            importButton: config.showImportButton !== false,
            clearAll: config.showClearAllButton !== false,
            undoRedo: config.enableUndoRedo !== false,
            multiSelect: config.enableMultiSelect !== false,
            sortOptions: config.enableSortOptions !== false,
            segmentHighlight: config.enableSegmentHighlight !== false,
            segmentDelete: config.enableSegmentDelete !== false,
            nearMeLocation: this.canSendToNearMe(),
            offsetLabelsToggle: config.showOffsetLabelsToggle !== false,
            offsetSegmentLabels: config.offsetSegmentLabels !== false,
            persistence: config.enablePersistence === true,
            terrain: this.terrainOn(),
            terrainGrade: this.terrainOn() && gradeLimit(this.terrainConfig()) > 0,
            labels: {
                point: config.pointButtonText || 'Point',
                distance: __tc(config.lineButtonText, "line"),
                freehandLine: __tc(config.freehandLineButtonText, "freehandLine"),
                rectangle: __tc(config.rectangleButtonText, "rectangle"),
                area: __tc(config.areaButtonText, "area"),
                freehandArea: __tc(config.freehandAreaButtonText, "freehandArea"),
                circle: __tc(config.circleButtonText, "circle"),
                triangle: __tc(config.triangleButtonText, "triangle"),
                segmentLabels: __tc(config.segmentLabelText, "showSegmentLabels"),
                tooltips: __tc(config.tooltipsToggleText, "showTooltips"),
                snapping: __tc(config.snappingToggleText, "enableSnapping"),
                undo: __tc(config.undoButtonText, "undo"),
                redo: __tc(config.redoButtonText, "redo"),
                displayOptions: __tc(config.displayOptionsHeaderText, "displayOptions"),
                units: __tc(config.unitsHeaderText, "unitsCoordinates"),
                statistics: __tc(config.statisticsHeaderText, "summaryStatistics"),
                measurements: __tc(config.measurementsHeaderText, "measurements")
            }
        };
    }

    componentWillUnmount() {
        this._isMounted = false;
        if (this.navAbort) { this.navAbort.abort(); this.navAbort = null; }
        if (this.terrainAbort) { this.terrainAbort.abort(); this.terrainAbort = null; }
        this.clearProfileMarker();
        this.resumeMapPopups();
        if (this.deleteToastTimer) { clearTimeout(this.deleteToastTimer); this.deleteToastTimer = null; }
        if (this.noticeToastTimer) { clearTimeout(this.noticeToastTimer); this.noticeToastTimer = null; }
        if (this.persistTimer) {
            // Flush the pending save synchronously so a fast page close never loses data
            clearTimeout(this.persistTimer);
            this.persistTimer = null;
            if (this.persistenceEnabled()) {
                try {
                    if (this.state.measurements.length === 0) {
                        window.localStorage.removeItem(this.persistenceKey);
                    } else {
                        const fc = this.buildGeoJSONFeatureCollection(this.state.measurements);
                        window.localStorage.setItem(this.persistenceKey, JSON.stringify(fc));
                    }
                } catch (err) { /* non-fatal */ }
            }
        }
        if (this.copiedFlashTimer) { clearTimeout(this.copiedFlashTimer); this.copiedFlashTimer = null; }
        this.cleanup();
        document.removeEventListener('click', this.handleDocumentClick);
        document.removeEventListener('click', this.handleClickOutside);
        document.removeEventListener('keydown', this.handleKeyDown);

        // Clean up ResizeObserver
        if (this.resizeObserver) {
            this.resizeObserver.disconnect();
            this.resizeObserver = null;
        }
    }

    /** setState wrapper that no-ops after unmount — eliminates the "Can't perform a React state update on an unmounted component" warnings from async paths. */
    safeSetState(patch: any, cb?: () => void) {
        if (!this._isMounted) return;
        this.setState(patch, cb);
    }

    handleDocumentClick = (e: MouseEvent) => {
        const target = e.target as HTMLElement;
        if (!target.closest('.export-dropdown-container')) {
            this.closeAllDropdowns();
        }
    }

    handleClickOutside = (event: MouseEvent) => {
        // Close dropdowns when clicking outside
        const target = event.target as Element;
        if (!target.closest('.dropdown-menu-root')) {
            this.setState({
                exportAllDropdownOpen: false,
                exportDropdownOpen: {}
            });
        }
    };

    handleKeyDown = (event: KeyboardEvent) => {
        const config = this.props.config || {};
        const enableUndoRedo = config.enableUndoRedo !== false;

        // Esc priority:
        // 1) If a detail view is open, close it (no other handlers fire)
        // 2) Otherwise, cancel the active drawing tool
        if (event.key === 'Escape') {
            const target = event.target as HTMLElement;
            const inEditable = target && (
                target.tagName === 'INPUT' ||
                target.tagName === 'TEXTAREA' ||
                target.tagName === 'SELECT' ||
                target.isContentEditable
            );
            const dialogOpen = this.state.showClearAllDialog || this.state.showImportSuccessDialog || this.state.showImportErrorDialog || this.state.showPDFExportDialog || this.state.showShortcutsHelp || this.state.helpOpen;
            if (!inEditable && !dialogOpen) {
                if (this.state.detailViewMeasurementId) {
                    event.preventDefault();
                    this.exitDetailView();
                    return;
                }
                if (this.state.currentTool) {
                    event.preventDefault();
                    this.activateTool(this.state.currentTool as any);
                    return;
                }
            }
        }

        if (!enableUndoRedo) return;

        // Check for Ctrl+Z (Undo) or Cmd+Z on Mac
        if ((event.ctrlKey || event.metaKey) && event.key === 'z' && !event.shiftKey) {
            event.preventDefault();
            this.undo();
        }
        // Check for Ctrl+Y (Redo) or Ctrl+Shift+Z (Redo) or Cmd+Shift+Z on Mac
        else if ((event.ctrlKey || event.metaKey) && (event.key === 'y' || (event.shiftKey && event.key === 'z'))) {
            event.preventDefault();
            this.redo();
        }
    };

    recordAction(action: HistoryAction) {
        const config = this.props.config || {};
        const enableUndoRedo = config.enableUndoRedo !== false;
        const maxUndoSteps = 50; // Default max history depth

        if (!enableUndoRedo) return;

        this.setState(prevState => {
            const newUndoStack = [...prevState.undoStack, action];

            // Limit stack size
            if (newUndoStack.length > maxUndoSteps) {
                newUndoStack.shift();
            }

            return {
                undoStack: newUndoStack,
                redoStack: [] // Clear redo stack when new action is performed
            };
        });
    }

    canUndo(): boolean {
        return this.state.undoStack.length > 0;
    }

    canRedo(): boolean {
        return this.state.redoStack.length > 0;
    }

    undo() {
        if (!this.canUndo()) return;

        const action = this.state.undoStack[this.state.undoStack.length - 1];

        if (action.type === 'ADD') {
            // Undo ADD: remove the measurement
            const measurement = this.state.measurements.find(m => m.id === action.measurement.id);
            if (measurement) {
                // Remove graphics
                this.sketchLayer.remove(measurement.graphic);

                // Remove all labels associated with this measurement
                const labelsToRemove = this.labelLayer.graphics.filter(g => {
                    return g.attributes && g.attributes.measurementId === action.measurement.id;
                });
                labelsToRemove.forEach(label => this.labelLayer.remove(label));

                // Update state
                this.setState(prevState => ({
                    measurements: prevState.measurements.filter(m => m.id !== action.measurement.id),
                    expandedMeasurements: new Set(
                        Array.from(prevState.expandedMeasurements).filter(id => id !== action.measurement.id)
                    ),
                    undoStack: prevState.undoStack.slice(0, -1),
                    redoStack: [...prevState.redoStack, action]
                }));
            }
        } else if (action.type === 'DELETE') {
            // Undo DELETE: restore the measurement
            const measurement = action.measurement;

            // Re-add the graphic
            this.sketchLayer.add(measurement.graphic);

            // Re-add labels
            this.addLabelsForMeasurement(measurement);

            // Update state
            this.setState(prevState => ({
                measurements: [...prevState.measurements, measurement],
                undoStack: prevState.undoStack.slice(0, -1),
                redoStack: [...prevState.redoStack, action]
            }));
        } else if (action.type === 'MODIFY' && action.previousMeasurement) {
            // Undo MODIFY: restore previous state
            const currentMeasurement = this.state.measurements.find(m => m.id === action.measurement.id);
            if (currentMeasurement) {
                // Remove current graphic and labels
                this.sketchLayer.remove(currentMeasurement.graphic);
                const labelsToRemove = this.labelLayer.graphics.filter(g => {
                    return g.attributes && g.attributes.measurementId === action.measurement.id;
                });
                labelsToRemove.forEach(label => this.labelLayer.remove(label));

                // Restore previous graphic and labels
                this.sketchLayer.add(action.previousMeasurement.graphic);
                this.addLabelsForMeasurement(action.previousMeasurement);

                // Update state
                this.setState(prevState => ({
                    measurements: prevState.measurements.map(m =>
                        m.id === action.measurement.id ? action.previousMeasurement : m
                    ),
                    undoStack: prevState.undoStack.slice(0, -1),
                    redoStack: [...prevState.redoStack, action]
                }), () => this.refreshNearMeLocation(action.measurement.id));
            }
        }
    }

    redo() {
        if (!this.canRedo()) return;

        const action = this.state.redoStack[this.state.redoStack.length - 1];

        if (action.type === 'ADD') {
            // Redo ADD: add the measurement back
            const measurement = action.measurement;

            // Re-add the graphic
            this.sketchLayer.add(measurement.graphic);

            // Re-add labels
            this.addLabelsForMeasurement(measurement);

            // Update state
            this.setState(prevState => ({
                measurements: [...prevState.measurements, measurement],
                undoStack: [...prevState.undoStack, action],
                redoStack: prevState.redoStack.slice(0, -1)
            }));
        } else if (action.type === 'DELETE') {
            // Redo DELETE: remove the measurement again
            const measurement = this.state.measurements.find(m => m.id === action.measurement.id);
            if (measurement) {
                // Remove graphics
                this.sketchLayer.remove(measurement.graphic);

                // Remove all labels
                const labelsToRemove = this.labelLayer.graphics.filter(g => {
                    return g.attributes && g.attributes.measurementId === action.measurement.id;
                });
                labelsToRemove.forEach(label => this.labelLayer.remove(label));

                // Update state
                this.setState(prevState => ({
                    measurements: prevState.measurements.filter(m => m.id !== action.measurement.id),
                    expandedMeasurements: new Set(
                        Array.from(prevState.expandedMeasurements).filter(id => id !== action.measurement.id)
                    ),
                    undoStack: [...prevState.undoStack, action],
                    redoStack: prevState.redoStack.slice(0, -1)
                }));
            }
        } else if (action.type === 'MODIFY') {
            // Redo MODIFY: apply the modification again
            const previousMeasurement = this.state.measurements.find(m => m.id === action.measurement.id);
            if (previousMeasurement) {
                // Remove current graphic and labels
                this.sketchLayer.remove(previousMeasurement.graphic);
                const labelsToRemove = this.labelLayer.graphics.filter(g => {
                    return g.attributes && g.attributes.measurementId === action.measurement.id;
                });
                labelsToRemove.forEach(label => this.labelLayer.remove(label));

                // Apply modified graphic and labels
                this.sketchLayer.add(action.measurement.graphic);
                this.addLabelsForMeasurement(action.measurement);

                // Update state
                this.setState(prevState => ({
                    measurements: prevState.measurements.map(m =>
                        m.id === action.measurement.id ? action.measurement : m
                    ),
                    undoStack: [...prevState.undoStack, action],
                    redoStack: prevState.redoStack.slice(0, -1)
                }), () => this.refreshNearMeLocation(action.measurement.id));
            }
        }
    }

    addLabelsForMeasurement(measurement: MeasurementRecord) {
        // Add main label
        const labelText = this.getMeasurementLabelText(measurement);
        const labelGraphic = this.createLabelGraphic(measurement.geometry, labelText, measurement.id, measurement.color);
        this.labelLayer.add(labelGraphic);

        // Add segment labels if applicable and enabled
        // Skip segment labels for polylines with only 2 vertices (single segment) - show only total
        const geometry = measurement.geometry;
        const isSimpleLine = geometry.type === 'polyline' && geometry.paths[0] && geometry.paths[0].length === 2;

        if (this.state.showSegmentLabels && measurement.segments && measurement.segments.length > 0 && !isSimpleLine) {
            measurement.segments.forEach((segment, index) => {
                const segmentLabelGraphic = this.createSegmentLabelGraphic(segment, measurement, index);
                this.labelLayer.add(segmentLabelGraphic);
            });
        }
    }


    /** "Label: value unit" in the app language, e.g. "Distance: 1.25 miles". */
    labelLine(key: string, value: number, unit: string): string {
        return __t('fieldValue', { label: __t(key), value: this.formatMeasure(value, unit) });
    }

    distanceLabelText(distance: number, linearUnit: string): string {
        return this.labelLine('distance', distance, linearUnit);
    }

    circleLabelText(radius: number, circumference: number, area: number, linearUnit: string, areaUnit: string): string {
        return [
            this.labelLine('radius', radius, linearUnit),
            this.labelLine('circumference', circumference, linearUnit),
            this.labelLine('area', area, areaUnit)
        ].join('\n');
    }

    areaLabelText(area: number, perimeter: number, areaUnit: string, linearUnit: string): string {
        return [
            this.labelLine('area', area, areaUnit),
            this.labelLine('perimeter', perimeter, linearUnit)
        ].join('\n');
    }

    triangleLabelText(sideLength: number, perimeter: number, area: number, linearUnit: string, areaUnit: string): string {
        return [
            this.labelLine('sideLength', sideLength, linearUnit),
            this.labelLine('perimeter', perimeter, linearUnit),
            this.labelLine('area', area, areaUnit)
        ].join('\n');
    }

    /**
     * Text for the PDF in the app language. jsPDF's built-in fonts only cover Latin-1,
     * so text in another script (Chinese, Arabic, Cyrillic and so on) would print as
     * garbage; English is used for those languages instead.
     */
    pdfT(id: string, values?: { [key: string]: any }): string {
        const t = __t(id, values);
        if (!/[^\u0000-ÿ]/.test(t)) return t;
        const en: string = (__enMessages as any)[id] ?? id;
        return en.replace(/\{(\w+)\}/g, (m: string, k: string) => (values && values[k] != null ? String(values[k]) : m));
    }

    /** "Label: value" line for the PDF. */
    pdfField(key: string, value: string | number): string {
        return this.pdfT('fieldValue', { label: this.pdfT(key), value: String(value) });
    }

    /** Measurement type name for the PDF ("Distance", "Circle" ...). */
    pdfTypeName(type: string): string {
        const key = type === 'distance' ? 'distance' : type;
        if ((__enMessages as any)[key]) return this.pdfT(key);
        return type.charAt(0).toUpperCase() + type.slice(1);
    }

    getMeasurementLabelText(measurement: MeasurementRecord): string {
        const geometry = measurement.geometry;
        let labelText: string;

        if (geometry.type === 'point') {
            labelText = this.getPointLabelText(measurement.coordinates);
        } else if (geometry.type === 'polyline') {
            labelText = this.distanceLabelText(measurement.totalDistance, measurement.linearUnit);
        } else if (measurement.type === 'circle') {
            labelText = this.circleLabelText(measurement.radius, measurement.perimeter, measurement.totalArea, measurement.linearUnit, measurement.areaUnit);
        } else {
            labelText = this.areaLabelText(measurement.totalArea, measurement.perimeter, measurement.areaUnit, measurement.linearUnit);
        }

        return labelText;
    }

    createLabelGraphic(geometry: any, labelText: string, measurementId: string, color: string): any {
        const config = this.props.config || {};

        let labelPoint;
        if (geometry.type === 'point') {
            labelPoint = geometry;
        } else if (geometry.type === 'polyline') {
            // For single-segment lines (2 vertices), calculate true geometric midpoint
            const isSimpleLine = geometry.paths[0] && geometry.paths[0].length === 2;

            if (isSimpleLine) {
                // Calculate geometric midpoint between the two vertices
                const start = geometry.paths[0][0];
                const end = geometry.paths[0][1];
                const midX = (start[0] + end[0]) / 2;
                const midY = (start[1] + end[1]) / 2;

                labelPoint = new this.Point({
                    x: midX,
                    y: midY,
                    spatialReference: geometry.spatialReference
                });
            } else {
                // For multi-segment lines, use the middle vertex
                const midIndex = Math.floor(geometry.paths[0].length / 2);
                const midPoint = geometry.paths[0][midIndex];
                labelPoint = new this.Point({
                    x: midPoint[0],
                    y: midPoint[1],
                    spatialReference: geometry.spatialReference
                });
            }
        } else {
            labelPoint = geometry.centroid;
        }

        // Calculate angle for single-segment polylines
        let labelAngle = 0;
        const isSimpleLine = geometry.type === 'polyline' && geometry.paths[0] && geometry.paths[0].length === 2;

        if (isSimpleLine && this.state.jimuMapView && this.state.jimuMapView.view) {
            const view = this.state.jimuMapView.view;
            const start = geometry.paths[0][0];
            const end = geometry.paths[0][1];

            // Create points in map coordinates
            const startPoint = new this.Point({
                x: start[0],
                y: start[1],
                spatialReference: geometry.spatialReference
            });
            const endPoint = new this.Point({
                x: end[0],
                y: end[1],
                spatialReference: geometry.spatialReference
            });

            // Convert to screen coordinates
            const startScreen = view.toScreen(startPoint);
            const endScreen = view.toScreen(endPoint);

            if (startScreen && endScreen) {
                // Calculate angle in screen space
                const dx = endScreen.x - startScreen.x;
                const dy = endScreen.y - startScreen.y;
                labelAngle = Math.atan2(dy, dx) * (180 / Math.PI);

                // Normalize angle to keep text readable (avoid upside-down text)
                if (labelAngle > 90) {
                    labelAngle -= 180;
                } else if (labelAngle < -90) {
                    labelAngle += 180;
                }
            }
        }

        // Lines: run the label parallel to the line and, with Offset Labels on, clear of it
        let mainVerticalAlignment: 'top' | 'bottom' | undefined;
        const simpleLinePlacement = this.getLineLabelPlacement(geometry);
        if (simpleLinePlacement) {
            labelPoint = simpleLinePlacement.point;
            labelAngle = simpleLinePlacement.angle;
            mainVerticalAlignment = simpleLinePlacement.verticalAlignment;
        }

        const textSymbol = new this.TextSymbol({
            text: labelText,
            color: config.labelColor || 'white',
            haloColor: config.labelHaloColor || color,
            haloSize: config.labelHaloSize ?? 2,
            font: {
                size: config.labelFontSize || (geometry.type === 'point' ? 10 : 12),
                family: config.labelFontFamily || 'Arial',
                weight: config.labelFontWeight || 'bold',
                style: config.labelFontStyle || 'normal'
            },
            angle: labelAngle,  // Apply rotation for single-segment lines
            ...(mainVerticalAlignment ? { verticalAlignment: mainVerticalAlignment } : {}),
            yoffset: geometry.type === 'point' ? -15 : 0
        });

        const labelGraphic = new this.Graphic({
            geometry: labelPoint,
            symbol: textSymbol,
            attributes: {
                measurementId: measurementId,
                labelType: 'main'
            }
        });

        return labelGraphic;
    }

    /**
     * Works out how a segment label should sit on the map: the point it is anchored at, the
     * rotation that follows the segment and, when Offset Labels is on (the default), a vertical
     * alignment plus a gap in screen pixels so the text sits entirely off the line.
     * Lines put the text above the segment. Shapes put it on the outside of the shape, so labels
     * do not pile up inside small polygons. The gap is applied by moving the anchor point in
     * screen space, so it does not depend on how a symbol offset interacts with rotation. The
     * anchor is re-placed after each zoom or pan (see repositionSegmentLabels) so the gap stays
     * the same size on screen.
     */
    getSegmentLabelPlacement(geometry: any, startCoords: number[], endCoords: number[], forceSide?: 'top' | 'bottom'): { point: any, angle: number, verticalAlignment?: 'top' | 'bottom' } {
        const SEGMENT_LABEL_GAP_PX = 8;
        const mid = new this.Point({
            x: (startCoords[0] + endCoords[0]) / 2,
            y: (startCoords[1] + endCoords[1]) / 2,
            spatialReference: geometry.spatialReference
        });
        let angle = 0;
        const offsetOn = this.state.offsetSegmentLabels !== false;
        let verticalAlignment: 'top' | 'bottom' | undefined = offsetOn ? 'bottom' : undefined;
        const view = this.state.jimuMapView && this.state.jimuMapView.view;

        if (!view) return { point: mid, angle, verticalAlignment };

        const toScreenXY = (c: number[]) => {
            const sp = view.toScreen(new this.Point({ x: c[0], y: c[1], spatialReference: geometry.spatialReference }));
            return sp ? { x: sp.x, y: sp.y } : null;
        };

        const a = toScreenXY(startCoords);
        const b = toScreenXY(endCoords);
        if (!a || !b) return { point: mid, angle, verticalAlignment };

        // Angle in screen space (y increases downward), kept readable (never upside down)
        angle = Math.atan2(b.y - a.y, b.x - a.x) * (180 / Math.PI);
        if (angle > 90) angle -= 180;
        else if (angle < -90) angle += 180;

        if (!offsetOn) return { point: mid, angle, verticalAlignment };

        // "Up" in the text's own frame, in screen coordinates
        const rad = angle * Math.PI / 180;
        const upX = Math.sin(rad);
        const upY = -Math.cos(rad);
        const midX = (a.x + b.x) / 2;
        const midY = (a.y + b.y) / 2;

        // For shapes, put the label on the outside: test a point just above the segment;
        // if it falls inside the shape, put the label below instead.
        if (geometry.type === 'polygon' && geometry.rings && geometry.rings[0]) {
            const probe = { x: midX + upX * 6, y: midY + upY * 6 };
            const ring = geometry.rings[0].map((c: number[]) => toScreenXY(c));
            if (ring.every((pt: any) => pt)) {
                let inside = false;
                for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
                    const xi = ring[i].x, yi = ring[i].y, xj = ring[j].x, yj = ring[j].y;
                    if ((yi > probe.y) !== (yj > probe.y) &&
                        probe.x < (xj - xi) * (probe.y - yi) / (yj - yi) + xi) {
                        inside = !inside;
                    }
                }
                if (inside) verticalAlignment = 'top';
            }
        }

        if (forceSide) verticalAlignment = forceSide;

        // Move the anchor off the line by the gap, on the side the text will sit
        const dir = verticalAlignment === 'top' ? -1 : 1;
        let point = mid;
        try {
            const moved = view.toMap({ x: midX + upX * SEGMENT_LABEL_GAP_PX * dir, y: midY + upY * SEGMENT_LABEL_GAP_PX * dir });
            if (moved && isFinite(moved.x) && isFinite(moved.y)) {
                point = new this.Point({ x: moved.x, y: moved.y, spatialReference: moved.spatialReference || geometry.spatialReference });
            }
        } catch (_) { /* keep the midpoint */ }

        return { point, angle, verticalAlignment };
    }

    /**
     * Placement for the main Distance label of a two-point line, so it can run parallel to the
     * line and sit clear of it (Offset Labels). Returns null for any other geometry, which keeps
     * the existing placement.
     */
    getSimpleLineLabelPlacement(geometry: any): { point: any, angle: number, verticalAlignment?: 'top' | 'bottom' } | null {
        if (!geometry || geometry.type !== 'polyline' || !geometry.paths || !geometry.paths[0] || geometry.paths[0].length !== 2) return null;
        return this.getSegmentLabelPlacement(geometry, geometry.paths[0][0], geometry.paths[0][1]);
    }

    /**
     * Placement for the main Distance label of any line. Two-point lines use the line itself.
     * With Offset Labels on, a longer line puts the label on its longest segment, parallel to it,
     * on the opposite side from that segment's own label so the two never overlap. With Offset
     * Labels off, returns null and the label stays horizontal at the middle vertex as before.
     */
    getLineLabelPlacement(geometry: any): { point: any, angle: number, verticalAlignment?: 'top' | 'bottom' } | null {
        const simple = this.getSimpleLineLabelPlacement(geometry);
        if (simple) return simple;
        if (this.state.offsetSegmentLabels === false) return null;
        if (!geometry || geometry.type !== 'polyline' || !geometry.paths || !geometry.paths[0] || geometry.paths[0].length < 3) return null;
        const pts = geometry.paths[0];
        let best = 0;
        let bestLen = -1;
        for (let i = 0; i < pts.length - 1; i++) {
            const len = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
            if (len > bestLen) { bestLen = len; best = i; }
        }
        return this.getSegmentLabelPlacement(geometry, pts[best], pts[best + 1], 'top');
    }

    /**
     * Re-places every segment label (anchor, angle, side) for the current view. Called when the
     * view stops moving so the gap keeps its screen size after a zoom, and so the text angle
     * stays right if the view is rotated.
     */
    repositionSegmentLabels() {
        if (!this.labelLayer || !this.state.showSegmentLabels || !this.state.jimuMapView) return;
        try {
            this.labelLayer.graphics.toArray().forEach((g: any) => {
                if (!g.attributes) return;
                if (g.attributes.labelType === 'main') {
                    // Two-point lines: keep the Distance label parallel and clear of the line
                    const mm = this.state.measurements.find(x => x.id === g.attributes.measurementId);
                    const lp = mm && mm.geometry ? this.getLineLabelPlacement(mm.geometry) : null;
                    const lsym = lp && g.symbol && g.symbol.clone ? g.symbol.clone() : null;
                    if (lp && lsym) {
                        lsym.angle = lp.angle;
                        lsym.verticalAlignment = lp.verticalAlignment || 'baseline';
                        g.geometry = lp.point;
                        g.symbol = lsym;
                    }
                    return;
                }
                if (g.attributes.labelType !== 'segment') return;
                const m = this.state.measurements.find(x => x.id === g.attributes.measurementId);
                if (!m || !m.geometry || !m.segments) return;
                const idx = m.segments.findIndex(sg => sg.id === g.attributes.segmentId);
                if (idx < 0) return;
                const pts = m.geometry.type === 'polyline' ? m.geometry.paths[0] : (m.geometry.rings && m.geometry.rings[0]);
                if (!pts || !pts[idx] || !pts[idx + 1]) return;
                const placement = this.getSegmentLabelPlacement(m.geometry, pts[idx], pts[idx + 1]);
                const sym = g.symbol && g.symbol.clone ? g.symbol.clone() : null;
                if (!sym) return;
                sym.angle = placement.angle;
                sym.verticalAlignment = placement.verticalAlignment || 'baseline';
                g.geometry = placement.point;
                g.symbol = sym;
            });
        } catch (error) {
            console.error('Error repositioning segment labels:', error);
        }
    }

    createSegmentLabelGraphic(segment: SegmentRecord, measurement: MeasurementRecord, segmentIndex: number): any {
        const config = this.props.config || {};
        const geometry = measurement.geometry;

        // Calculate midpoint of the segment
        const startCoords = geometry.type === 'polyline'
            ? geometry.paths[0][segmentIndex]
            : geometry.rings[0][segmentIndex];
        const endCoords = geometry.type === 'polyline'
            ? geometry.paths[0][segmentIndex + 1]
            : geometry.rings[0][segmentIndex + 1];

        if (!startCoords || !endCoords) {
            return null;
        }

        const midX = (startCoords[0] + endCoords[0]) / 2;
        const midY = (startCoords[1] + endCoords[1]) / 2;

        const placement = this.getSegmentLabelPlacement(geometry, startCoords, endCoords);

        const segmentTextSymbol = new this.TextSymbol({
            text: `${segment.label}: ${this.formatMeasure(segment.distance, measurement.linearUnit)}`,
            color: config.segmentLabelColor || config.labelColor || 'white',
            haloColor: config.segmentLabelHaloColor || config.labelHaloColor || measurement.color,
            haloSize: config.segmentLabelHaloSize ?? config.labelHaloSize ?? 1.5,
            font: {
                size: config.segmentLabelFontSize || 10,
                family: config.segmentLabelFontFamily || 'Arial',
                weight: config.segmentLabelFontWeight || 'normal',
                style: config.segmentLabelFontStyle || 'normal'
            },
            angle: placement.angle,  // Apply rotation to align with segment
            ...(placement.verticalAlignment ? { verticalAlignment: placement.verticalAlignment } : {})
        });

        const segmentLabelGraphic = new this.Graphic({
            geometry: placement.point,
            symbol: segmentTextSymbol,
            attributes: {
                measurementId: measurement.id,
                labelType: 'segment',
                segmentId: segment.id
            }
        });

        return segmentLabelGraphic;
    }


    cleanup() {
        // Cleanup triangle handlers
        if (typeof this.cleanupTriangleHandlers === 'function') {
            this.cleanupTriangleHandlers();
        }

        // Explicitly remove sketch event handler refs (belt-and-suspenders alongside sketchWidget.destroy())
        this.sketchHandlers.forEach(h => { try { h.remove(); } catch (_) { /* already removed */ } });
        this.sketchHandlers = [];

        if (this.coordReadout && this.coordReadout.parentNode) {
            try { this.coordReadout.parentNode.removeChild(this.coordReadout); } catch (_) { /* already removed */ }
        }
        this.coordReadout = null;

        if (this.state.sketchWidget) {
            try {
                this.state.sketchWidget.destroy();
            } catch (e) {
                console.warn('Error destroying sketch widget:', e);
            }
        }

        if (this.sketchLayer && this.state.jimuMapView) {
            try {
                this.state.jimuMapView.view.map.remove(this.sketchLayer);
            } catch (e) { }
        }

        if (this.labelLayer && this.state.jimuMapView) {
            try {
                this.state.jimuMapView.view.map.remove(this.labelLayer);
            } catch (e) { }
        }

        if (this.highlightLayer && this.state.jimuMapView) {
            try {
                this.state.jimuMapView.view.map.remove(this.highlightLayer);
            } catch (e) { }
        }

        // Drop per-measurement ref entries (Maps don't auto-shrink)
        this.exportTriggerRefs.clear();
        this.overflowTriggerRefs.clear();
    }

    // Universal coordinate conversion - handles any spatial reference
    /**
     * Pure JS UTM → WGS84 conversion. Works without WASM or JSAPI projection engine.
     * Handles WGS84 UTM zones (326xx North, 327xx South) and NAD83 UTM zones (269xx).
     */
    utmToWgs84(easting: number, northing: number, wkid: number): [number, number] | null {
        try {
            // Determine zone number and hemisphere from wkid
            let zone: number, isSouth: boolean;
            if (wkid >= 32601 && wkid <= 32660) { zone = wkid - 32600; isSouth = false; }
            else if (wkid >= 32701 && wkid <= 32760) { zone = wkid - 32700; isSouth = true; }
            else if (wkid >= 26901 && wkid <= 26923) { zone = wkid - 26900; isSouth = false; }
            else return null;

            const a = 6378137.0, f = 1 / 298.257223563;
            const b = a * (1 - f), e2 = 1 - (b * b) / (a * a);
            const k0 = 0.9996, E0 = 500000;
            const N0 = isSouth ? 10000000 : 0;

            const x = easting - E0, y = northing - N0;
            const M = y / k0;
            const mu = M / (a * (1 - e2 / 4 - 3 * e2 * e2 / 64));
            const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
            const phi1 = mu
                + (3 * e1 / 2 - 27 * e1 * e1 * e1 / 32) * Math.sin(2 * mu)
                + (21 * e1 * e1 / 16 - 55 * e1 * e1 * e1 * e1 / 32) * Math.sin(4 * mu)
                + (151 * e1 * e1 * e1 / 96) * Math.sin(6 * mu);
            const N1 = a / Math.sqrt(1 - e2 * Math.sin(phi1) * Math.sin(phi1));
            const T1 = Math.tan(phi1) * Math.tan(phi1);
            const C1 = e2 * Math.cos(phi1) * Math.cos(phi1) / (1 - e2);
            const R1 = a * (1 - e2) / Math.pow(1 - e2 * Math.sin(phi1) * Math.sin(phi1), 1.5);
            const D = x / (N1 * k0);
            const lat = phi1 - (N1 * Math.tan(phi1) / R1) * (
                D * D / 2 -
                (5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * e2) * D * D * D * D / 24 +
                (61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * e2 - 3 * C1 * C1) * D * D * D * D * D * D / 720
            );
            const lon0 = ((zone - 1) * 6 - 180 + 3) * Math.PI / 180;
            const lon = lon0 + (
                D -
                (1 + 2 * T1 + C1) * D * D * D / 6 +
                (5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * e2 + 24 * T1 * T1) * D * D * D * D * D / 120
            ) / Math.cos(phi1);
            return [lon * 180 / Math.PI, lat * 180 / Math.PI];
        } catch (_) {
            return null;
        }
    }

    convertToGeographic(x: number, y: number, spatialReference: any): [number, number] {
        try {
            const wkid = spatialReference?.wkid || spatialReference?.latestWkid || 0

            // WGS84 (4326)
            if (wkid === 4326) return [x, y]

            // Web Mercator (3857 / 102100 / 102113)
            if ([3857, 102100, 102113].includes(wkid)) {
                return this.webMercatorUtils.xyToLngLat(x, y)
            }

            // JSAPI projection engine (any SR, but it is WebAssembly and cannot always load)
            if (this.projection) {
                try {
                    const point = new this.Point({ x, y, spatialReference })
                    const wgs84SR = new this.SpatialReference({ wkid: 4326 })
                    const projected = this.projection.project(point, wgs84SR)
                    if (projected && isFinite(projected.x) && isFinite(projected.y)) return [projected.x, projected.y]
                } catch (_) { /* fall through to the built-in math */ }
            }

            // Built-in math for State Plane and other Lambert, Transverse Mercator and Albers systems.
            // Needs no engine, so lat/long works in the Developer Edition client too.
            const pure = projectedToLonLat(spatialReference, x, y)
            if (pure) return pure

            // Pure JS UTM → WGS84 fallback (works in local dev without WASM)
            // Handles WGS84 UTM (326xx/327xx) and NAD83 UTM (269xx) zones
            const utmResult = this.utmToWgs84(x, y, wkid)
            if (utmResult) return utmResult

            // Unknown SR - return raw XY
            return [x, y]
        } catch (error) {
            return [x, y]
        }
    }

    // Get display name for spatial reference
    getSpatialReferenceLabel(spatialReference: any): string {
        if (!spatialReference) return __t("unknown");

        const wkid = spatialReference.wkid || spatialReference.latestWkid;

        // Common spatial reference names
        const srNames = {
            4326: 'WGS 84',
            3857: 'Web Mercator',
            102100: 'Web Mercator',
            32612: 'WGS 84 / UTM zone 12N',
            32613: 'WGS 84 / UTM zone 13N',
            32614: 'WGS 84 / UTM zone 14N',
            32615: 'WGS 84 / UTM zone 15N',
            32616: 'WGS 84 / UTM zone 16N',
            32617: 'WGS 84 / UTM zone 17N',
            32618: 'WGS 84 / UTM zone 18N',
            32619: 'WGS 84 / UTM zone 19N',
            2927: 'NAD83(HARN) / Washington South',
            2926: 'NAD83(HARN) / Washington North',
            2285: 'NAD83 / California zone 5',
            2286: 'NAD83 / California zone 6',
            2229: 'NAD83 / California zone 5 (ftUS)',
            2230: 'NAD83 / California zone 6 (ftUS)'
        };

        const name = srNames[wkid] || (spatialReference.name || 'Custom');
        return `${name} (${wkid})`;
    }

    // Format a decimal coordinate to DMS (Degrees Minutes Seconds)
    formatToDMS(decimal: number, isLat: boolean): string {
        const absolute = Math.abs(decimal);
        const degrees = Math.floor(absolute);
        const minutesDecimal = (absolute - degrees) * 60;
        const minutes = Math.floor(minutesDecimal);
        const seconds = ((minutesDecimal - minutes) * 60).toFixed(2);

        const direction = isLat
            ? (decimal >= 0 ? 'N' : 'S')
            : (decimal >= 0 ? 'E' : 'W');

        return `${degrees}° ${minutes}' ${seconds}" ${direction}`;
    }

    // Format a decimal coordinate to DDM (Degrees Decimal Minutes)
    formatToDDM(decimal: number, isLat: boolean): string {
        const absolute = Math.abs(decimal);
        const degrees = Math.floor(absolute);
        const minutes = ((absolute - degrees) * 60).toFixed(4);

        const direction = isLat
            ? (decimal >= 0 ? 'N' : 'S')
            : (decimal >= 0 ? 'E' : 'W');

        return `${degrees}° ${minutes}' ${direction}`;
    }

    // Format coordinates based on selected format
    formatCoordinate(lat: number, lon: number, format: 'decimal' | 'dms' | 'ddm'): { lat: string; lon: string } {
        switch (format) {
            case 'dms':
                return {
                    lat: this.formatToDMS(lat, true),
                    lon: this.formatToDMS(lon, false)
                };
            case 'ddm':
                return {
                    lat: this.formatToDDM(lat, true),
                    lon: this.formatToDDM(lon, false)
                };
            case 'decimal':
            default:
                return {
                    lat: `${lat.toFixed(6)}°`,
                    lon: `${lon.toFixed(6)}°`
                };
        }
    }

    /**
     * Lat/long for a stored point. Uses the stored values when they are real lat/long; otherwise
     * (the point was saved before any conversion was available) converts its X/Y again now.
     * Returns null when no conversion is possible, and the caller then shows X/Y.
     */
    resolveLatLon(point: { x: number; y: number; lat: number; lon: number; spatialReference?: any }): { lat: number, lon: number } | null {
        const valid = (lat: number, lon: number) => isFinite(lat) && isFinite(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180;
        if (!point) return null;
        const view = this.state.jimuMapView && this.state.jimuMapView.view;
        const sr = point.spatialReference || (view && view.spatialReference);
        const projected = !!sr && !sr.isGeographic && Number(sr.wkid) !== 4326;
        // On a projected map small X/Y values can pass as lat/long, so only trust stored values that differ from X/Y
        const storedIsRaw = projected && point.lat === point.y && point.lon === point.x;
        if (valid(point.lat, point.lon) && !storedIsRaw) return { lat: point.lat, lon: point.lon };
        if (sr && isFinite(point.x) && isFinite(point.y)) {
            const ll = this.convertToGeographic(point.x, point.y, sr);
            const converted = !(ll[0] === point.x && ll[1] === point.y) || !projected;
            if (converted && valid(ll[1], ll[0])) return { lat: ll[1], lon: ll[0] };
        }
        return null;
    }

    // Format point coordinates based on coordinate display mode
    getPointLabelText(coordinates: { x: number; y: number; lat: number; lon: number; spatialReference?: any }): string {
        if (this.state.coordinateDisplayMode === 'input' && coordinates.spatialReference) {
            return `X: ${coordinates.x.toFixed(2)}\nY: ${coordinates.y.toFixed(2)}`;
        } else {
            // Detect if lat/lon are actually raw projected coordinates (projection unavailable).
            // Valid geographic coordinates: lat -90..90, lon -180..180.
            const ll = this.resolveLatLon(coordinates);
            if (!ll) {
                // No conversion available for this spatial reference: show the map's own coordinates.
                return `X: ${coordinates.x.toFixed(2)}\nY: ${coordinates.y.toFixed(2)}`;
            }
            const formatted = this.formatCoordinate(ll.lat, ll.lon, this.state.coordinateFormat);
            return __t("latLatLonLon", { lat: formatted.lat, lon: formatted.lon });
        }
    }

    // Refresh all point labels when coordinate display mode changes
    refreshPointLabels() {
        const pointMeasurements = this.state.measurements.filter(m => m.type === 'point');
        pointMeasurements.forEach(measurement => {
            this.refreshSingleMeasurementLabels(measurement);
        });
    }

    // Format segment coordinates based on coordinate display mode
    formatSegmentCoords(point: { x: number; y: number; lat: number; lon: number }): string {
        if (this.state.coordinateDisplayMode === 'input') {
            return `(${point.x.toFixed(2)}, ${point.y.toFixed(2)})`;
        } else {
            const ll = this.resolveLatLon(point);
            if (!ll) {
                return `(${point.x.toFixed(2)}, ${point.y.toFixed(2)})`;
            }
            const formatted = this.formatCoordinate(ll.lat, ll.lon, this.state.coordinateFormat);
            return `(${formatted.lon}, ${formatted.lat})`;
        }
    }

    // Get segment coordinate value for CSV/export based on coordinate display mode
    getSegmentCoordValue(point: { x: number; y: number; lat: number; lon: number }, axis: 'x' | 'y'): number {
        if (this.state.coordinateDisplayMode === 'input') {
            return axis === 'x' ? point.x : point.y;
        } else {
            const ll = this.resolveLatLon(point);
            if (ll) return axis === 'x' ? ll.lon : ll.lat;
            return axis === 'x' ? point.lon : point.lat;
        }
    }

    async loadModules() {
        try {
            // Use loadArcGISJSAPIModules (async AMD callbacks) instead of ES dynamic imports.
            // ES dynamic imports of AMD externals get compiled by webpack as synchronous
            // requires, causing the entire JSAPI dependency chain to load at widget parse
            // time rather than lazily. loadArcGISJSAPIModules uses proper async AMD require.
            // FeatureSnappingLayerSource removed - snappingOptions.featureSources autocasts
            // plain objects { layer, enabled } in JSAPI 5.0, avoiding geometryEngineAsync deps.
            const [
                SketchViewModel,
                GraphicsLayer,
                Graphic,
                Point,
                Polyline,
                Polygon,
                TextSymbol,
                SimpleLineSymbol,
                SimpleFillSymbol,
                SimpleMarkerSymbol,
                webMercatorUtils,
                SpatialReference
            ] = await loadArcGISJSAPIModules([
                'esri/widgets/Sketch/SketchViewModel',
                'esri/layers/GraphicsLayer',
                'esri/Graphic',
                'esri/geometry/Point',
                'esri/geometry/Polyline',
                'esri/geometry/Polygon',
                'esri/symbols/TextSymbol',
                'esri/symbols/SimpleLineSymbol',
                'esri/symbols/SimpleFillSymbol',
                'esri/symbols/SimpleMarkerSymbol',
                'esri/geometry/support/webMercatorUtils',
                'esri/geometry/SpatialReference'
            ]);

            // Geometry operators replace geometryEngine (deprecated since Maps SDK 4.32).
            // Each one loads on its own, so one failure cannot take down the widget, and the
            // wait is capped: on the local dev server WASM can be blocked by CSP and an AMD
            // load then never settles. Measuring falls back to turf until they are ready.
            // Suppress the AMD scriptError noise during the attempt.
            const _origErr = console.error;
            const _suppressedErr = (...args: any[]) => {
                const s = String(args[0] || '');
                if (s.includes('scriptError') || s.includes('dojoLoader')) return;
                _origErr.apply(console, args);
            };
            console.error = _suppressedErr;
            try {
                await Promise.race([
                    this.loadGeometryOperators(),
                    new Promise<void>(resolve => setTimeout(resolve, 3000))
                ]);
            } catch (_) {
                // turf fallback used instead
            } finally {
                // Restore synchronously, but only if no one else has further-patched console.error in the meantime.
                if (console.error === _suppressedErr) {
                    console.error = _origErr;
                }
            }

            // Projection is loaded lazily on first coordinate conversion call (see loadProjectionLazy).
            // Loading it here via AMD causes a permanently hung await when WASM/CSP
            // blocks the script on the local EXB dev server (AMD errback never fires).
            // On deployed Portal servers it loads fine when first needed.

            this.Sketch = SketchViewModel;
            this.GraphicsLayer = GraphicsLayer;
            this.Graphic = Graphic;
            this.Point = Point;
            this.Polyline = Polyline;
            this.Polygon = Polygon;
            this.TextSymbol = TextSymbol;
            this.SimpleLineSymbol = SimpleLineSymbol;
            this.SimpleFillSymbol = SimpleFillSymbol;
            this.SimpleMarkerSymbol = SimpleMarkerSymbol;
            this.webMercatorUtils = webMercatorUtils;
            this.projection = null; // loaded lazily on first coordinate conversion - see loadProjectionLazy()
            this.SpatialReference = SpatialReference;
            this.FeatureSnappingLayerSource = null; // autocasting used instead

            this.setState({ modulesLoaded: true });
        } catch (error) {
            console.error('Failed to load modules:', error);
            const errMsg = (error && typeof error === 'object' && 'message' in error) ? (error as Error).message : String(error || 'unknown error');
            this.safeSetState({
                moduleLoadError: __t('failedToLoadModules', { error: errMsg })
            });
        }
    }

    // Background-load the projection engine after startup.
    // Called fire-and-forget so it never blocks widget initialization.
    // Sets this.projection when ready; coordinate conversion checks this.projection before use.
    loadProjectionLazy() {
        if (this.projection) return;

        // Temporarily filter console.error and console.log to suppress the AMD
        // scriptError that JSAPI's core.js emits when projection.js WASM is blocked
        // by CSP in local dev. The error originates inside core.js before our catch
        // runs, so this is the only way to suppress it.
        const origError = console.error;
        const origLog = console.log;
        const filter = (...args: any[]) => {
            const s = String(args[0] || '');
            if (s.includes('projection.js') || s.includes('dojoLoader') || s === '.') return;
            origError.apply(console, args);
        };
        const filterLog = (...args: any[]) => {
            const s = String(args[0] || '');
            if (s.includes('projection.js') || s.startsWith('src') || s.startsWith('info') || s === '.') return;
            origLog.apply(console, args);
        };
        console.error = filter;
        console.log = filterLog;

        const restore = () => {
            // Only restore if we still own the patch (avoid clobbering a later patch from another module).
            if (console.error === filter) console.error = origError;
            if (console.log === filterLog) console.log = origLog;
        };

        const engineReady = (engine: any) => {
            this.projection = engine;
            this.applyTooltipOptions();
            if (this.labelLayer) this.refreshPointLabels();
        };

        // The project operator is Esri's replacement for the older esri/geometry/projection module,
        // so it is tried first; the older module is only a fallback for SDK builds without it.
        loadArcGISJSAPIModules(['esri/geometry/operators/projectOperator']).then(([op]) => {
            const ready = op.isLoaded && op.isLoaded() ? Promise.resolve() : op.load();
            return ready.then(() => engineReady({ project: (geometry: any, sr: any) => op.execute(geometry, sr) }));
        }).catch(() => {
            return loadArcGISJSAPIModules(['esri/geometry/projection']).then(([proj]) => {
                return proj.load().then(() => engineReady(proj));
            });
        }).catch(() => {
            // No engine (WebAssembly blocked, as in the Developer Edition client).
            // pureProjection.ts still converts State Plane and similar systems; others show X/Y.
        }).finally(restore);
    }

    /**
     * True when the Esri drawing tooltip would show the map's own coordinates (State Plane, for
     * example) but the user chose lat/long. In that case the tooltip's coordinates are hidden and
     * updateCoordinateReadout shows lat/long at the cursor instead. Uses the projection engine or the
     * built-in math (pureProjection.ts); if neither can convert this spatial reference, the Esri
     * tooltip keeps its coordinates so nothing is lost.
     */
    shouldUseOwnCoordinateReadout(): boolean {
        const view = this.state.jimuMapView && this.state.jimuMapView.view;
        const sr = view && view.spatialReference;
        if (!sr || !this.state.showTooltips) return false;
        if (this.state.coordinateDisplayMode !== 'webmercator') return false;
        if (sr.isWebMercator || sr.isGeographic) return false;
        return !!this.projection || canProjectToLonLat(sr);
    }

    getTooltipOptions(): any {
        return {
            enabled: this.state.showTooltips,
            visibleElements: { coordinates: !this.shouldUseOwnCoordinateReadout() }
        };
    }

    applyTooltipOptions() {
        if (this.state.sketchWidget) {
            this.state.sketchWidget.tooltipOptions = this.getTooltipOptions();
        }
    }

    hideCoordinateReadout() {
        if (this.coordReadout) this.coordReadout.style.display = 'none';
    }

    updateCoordinateReadout(e: any) {
        const view = this.state.jimuMapView && this.state.jimuMapView.view;
        const tool = this.state.currentTool;
        if (!view || !view.container || !tool || tool === 'edit' || !this.shouldUseOwnCoordinateReadout()) {
            this.hideCoordinateReadout();
            return;
        }
        try {
            const mp = view.toMap({ x: e.x, y: e.y });
            if (!mp) { this.hideCoordinateReadout(); return; }
            const ll = this.convertToGeographic(mp.x, mp.y, mp.spatialReference || view.spatialReference);
            if (!(ll[1] >= -90 && ll[1] <= 90 && ll[0] >= -180 && ll[0] <= 180)) {
                this.hideCoordinateReadout();
                return;
            }
            const formatted = this.formatCoordinate(ll[1], ll[0], this.state.coordinateFormat);

            if (!this.coordReadout) {
                const el = document.createElement('div');
                el.setAttribute('aria-hidden', 'true');
                el.style.cssText = 'position:absolute;z-index:5;pointer-events:none;padding:4px 8px;border-radius:4px;'
                    + 'background:rgba(255,255,255,0.95);color:#323232;border:1px solid #c0c0c0;'
                    + 'box-shadow:0 1px 4px rgba(0,0,0,0.25);font:12px Arial,sans-serif;white-space:pre;';
                this.coordReadout = el;
            }
            if (this.coordReadout.parentNode !== view.container) {
                view.container.appendChild(this.coordReadout);
            }
            this.coordReadout.textContent = __t("latLatLonLon", { lat: formatted.lat, lon: formatted.lon });
            this.coordReadout.style.left = `${e.x + 18}px`;
            this.coordReadout.style.top = `${Math.max(0, e.y - 48)}px`;
            this.coordReadout.style.display = 'block';
        } catch (_) {
            this.hideCoordinateReadout();
        }
    }

    onActiveViewChange = (jimuMapView: JimuMapView) => {
        if (jimuMapView) {
            this.setState({ jimuMapView }, () => {
                this.initializeSketch();

                // Only load projection engine for maps that need it (non-Web Mercator, non-WGS84).
                // Web Mercator and WGS84 coordinate display works via webMercatorUtils with no WASM.
                const wkid = jimuMapView.view?.spatialReference?.wkid
                    || jimuMapView.view?.spatialReference?.latestWkid
                    || 0;
                const noProjectionNeeded = [3857, 102100, 102113, 4326].includes(wkid);
                if (!noProjectionNeeded) {
                    this.loadProjectionLazy();
                }
            });
        }
    };

    initializeSketch() {
        if (!this.state.jimuMapView || !this.state.modulesLoaded) return;

        try {
            if (this.sketchLayer) {
                this.state.jimuMapView.view.map.remove(this.sketchLayer);
            }
            if (this.labelLayer) {
                this.state.jimuMapView.view.map.remove(this.labelLayer);
            }
            if (this.highlightLayer) {
                this.state.jimuMapView.view.map.remove(this.highlightLayer);
            }

            this.sketchLayer = new this.GraphicsLayer({
                title: 'Measurements',
                listMode: 'hide'
            });
            this.labelLayer = new this.GraphicsLayer({
                title: 'Measurement Labels',
                listMode: 'hide'
            });
            this.highlightLayer = new this.GraphicsLayer({
                title: 'Measurement Segment Highlight',
                listMode: 'hide'
            });

            // Highlight sits above the drawing and below the labels so the numbers stay readable.
            this.state.jimuMapView.view.map.addMany([this.sketchLayer, this.highlightLayer, this.labelLayer]);

            // Prepare feature snapping sources using plain objects (autocast by SnappingOptions)
            const featureSources = [];
            if (this.state.enableSnapping) {
                const map = this.state.jimuMapView.view.map;
                map.allLayers.forEach((layer: any) => {
                    if (layer.type === 'feature' && layer !== this.sketchLayer && layer !== this.labelLayer && layer !== this.highlightLayer) {
                        featureSources.push({ layer: layer, enabled: true });
                    }
                });
            }

            const snappingOptions: any = {
                enabled: this.state.enableSnapping,
                featureEnabled: this.state.enableSnapping,
                selfEnabled: this.state.enableSnapping
            };

            if (featureSources.length > 0) {
                snappingOptions.featureSources = featureSources;
            }

            const sketchWidget = new this.Sketch({
                view: this.state.jimuMapView.view,
                layer: this.sketchLayer,
                creationMode: 'update',
                // Force Web Mercator output regardless of map SR.
                // This lets webMercatorUtils.xyToLngLat() convert all vertices to
                // WGS84 for turf measurements without needing the projection engine.
                // The sketch layer itself will reproject visually on the map correctly.
                spatialReference: { wkid: 3857 },
                defaultUpdateOptions: {
                    enableRotation: true,
                    enableScaling: true,
                    enableZ: false,
                    multipleSelectionEnabled: false,
                    toggleToolOnClick: false,
                    reshapeOptions: {
                        edgeOperation: 'split',
                        shapeOperation: 'move',
                        vertexOperation: 'move'
                    },
                    tool: 'reshape'
                },
                tooltipOptions: this.getTooltipOptions(),
                snappingOptions: snappingOptions
            });

            // Remove handlers from any previous sketchWidget (e.g. after map view change)
            this.sketchHandlers.forEach(h => { try { h.remove(); } catch (_) { /* already removed */ } });
            this.sketchHandlers = [];

            const createHandle = sketchWidget.on('create', (event) => {
                if (event.state === 'active' || event.state === 'start') {
                    this.handleLiveMeasurement(event);
                } else if (event.state === 'complete') {
                    this.safeSetState({ liveMeasurement: null });
                    this.handleSketchComplete(event);
                }
            });

            const updateHandle = sketchWidget.on('update', (event) => {
                // Check if this is a delete operation
                if (event.toolEventInfo && event.toolEventInfo.type === 'delete-complete') {
                    this.handleGraphicDelete(event);
                } else if (event.state === 'active' || event.state === 'start') {
                    this.handleGraphicUpdate(event);
                } else if (event.state === 'complete') {
                    // Check if graphic still exists in layer (it might have been deleted)
                    const graphic = event.graphics && event.graphics[0];
                    if (graphic && this.sketchLayer.graphics.includes(graphic)) {
                        this.handleGraphicUpdateComplete(event);
                    } else if (graphic) {
                        // Graphic was deleted
                        this.handleGraphicDelete(event);
                    }
                }
            });

            this.sketchHandlers.push(createHandle, updateHandle);

            // Keep segment labels the same distance off their line after zooming or panning
            const watchedView = this.state.jimuMapView.view;

            // Lat/long cursor readout for maps whose own coordinates are not lat/long (State Plane)
            const moveHandle = watchedView.on('pointer-move', (evt: any) => this.updateCoordinateReadout(evt));
            const leaveHandle = watchedView.on('pointer-leave', () => this.hideCoordinateReadout());
            this.sketchHandlers.push(moveHandle, leaveHandle);
            loadArcGISJSAPIModules(['esri/core/reactiveUtils']).then(([reactiveUtils]) => {
                if (this.state.jimuMapView?.view !== watchedView) return;
                const stationaryHandle = reactiveUtils.watch(
                    () => watchedView.stationary,
                    (stationary: boolean) => { if (stationary) this.repositionSegmentLabels(); }
                );
                this.sketchHandlers.push(stationaryHandle);
            }).catch(() => { /* labels simply stay where they were placed */ });

            this.safeSetState({ sketchWidget });
        } catch (error) {
            console.error('Error initializing sketch:', error);
        }
    }

    handleSketchComplete(event: any) {
        const graphic = event.graphic;
        const geometryType = graphic.geometry.type;

        // Validate geometry before processing
        if (geometryType === 'polyline') {
            if (!graphic.geometry.paths || !graphic.geometry.paths[0] || graphic.geometry.paths[0].length < 2) {
                console.error('Invalid polyline: insufficient points');
                this.clearLiveLabel();
                return;
            }
        } else if (geometryType === 'polygon') {
            if (!graphic.geometry.rings || !graphic.geometry.rings[0] || graphic.geometry.rings[0].length < 4) {
                console.error('Invalid polygon: insufficient points (need at least 4 points for a closed polygon)');
                this.clearLiveLabel();
                return;
            }
        }

        // Clear live label BEFORE creating the measurement
        this.clearLiveLabel();

        if ((geometryType === 'point' && this.state.currentTool === 'point') ||
            (geometryType === 'polyline' && (this.state.currentTool === 'distance' || this.state.currentTool === 'freehand-polyline')) ||
            (geometryType === 'polygon' && (this.state.currentTool === 'area' || this.state.currentTool === 'freehand-polygon' || this.state.currentTool === 'rectangle' || this.state.currentTool === 'triangle')) ||
            (geometryType === 'polygon' && this.state.currentTool === 'circle')) {
            this.createMeasurement(graphic);
        }

        // Check continuous drawing config
        const continuousDrawing = this.props.config?.continuousDrawing !== false;

        if (continuousDrawing) {
            // Keep tool active - restart the same tool
            this.setState({ liveMeasurement: null }, () => {
                if (this.state.currentTool && this.state.sketchWidget) {
                    setTimeout(() => {
                        if (this.state.currentTool === 'point') {
                            this.state.sketchWidget.create('point');
                        } else if (this.state.currentTool === 'distance') {
                            this.state.sketchWidget.create('polyline');
                        } else if (this.state.currentTool === 'freehand-polyline') {
                            this.state.sketchWidget.create('polyline', { mode: 'freehand' });
                        } else if (this.state.currentTool === 'rectangle') {
                            this.state.sketchWidget.create('rectangle');
                        } else if (this.state.currentTool === 'area') {
                            this.state.sketchWidget.create('polygon');
                        } else if (this.state.currentTool === 'freehand-polygon') {
                            this.state.sketchWidget.create('polygon', { mode: 'freehand' });
                        } else if (this.state.currentTool === 'circle') {
                            this.state.sketchWidget.create('circle');
                        } else if (this.state.currentTool === 'triangle') {
                            this.state.sketchWidget.create('polygon');
                        }
                    }, 100);
                }
            });
        } else {
            // Reset tool state and clear live measurement
            this.setState({ currentTool: null, liveMeasurement: null });
        }
    }

    handleLiveMeasurement(event: any) {
        if (!event.graphic || !event.graphic.geometry) return;

        // Check if live measurement display is enabled
        const config = this.props.config || {};
        const showLiveMeasurement = config.showLiveMeasurement !== false;

        if (!showLiveMeasurement) {
            // Skip live measurement display if disabled
            return;
        }

        const geometry = event.graphic.geometry;
        const geometryType = geometry.type;

        try {
            if (geometryType === 'polyline' && geometry.paths && geometry.paths[0] && geometry.paths[0].length > 1) {
                const distance = this.measureLength(geometry, this.state.currentLinearUnit);

                this.setState({
                    liveMeasurement: {
                        value: this.distanceLabelText(distance, this.state.currentLinearUnit),
                        type: 'distance'
                    }
                });

                // Update live label
                this.updateLiveLabel(geometry, this.distanceLabelText(distance, this.state.currentLinearUnit), 'polyline');
            } else if (geometryType === 'polygon' && geometry.rings && geometry.rings[0] && geometry.rings[0].length > 2) {
                const rings = geometry.rings[0];
                const areaConverted = this.measureArea(geometry, this.state.currentAreaUnit);
                const perimeter = this.measureLength(geometry, this.state.currentLinearUnit);

                if (this.state.currentTool === 'circle') {
                    const centerX = geometry.centroid.x;
                    const centerY = geometry.centroid.y;
                    const edgePoint = rings[0];
                    const radius = this.measurePointDistance(centerX, centerY, edgePoint[0], edgePoint[1], geometry.spatialReference, this.state.currentLinearUnit);

                    this.setState({
                        liveMeasurement: {
                            value: this.circleLabelText(radius, perimeter, areaConverted, this.state.currentLinearUnit, this.state.currentAreaUnit),
                            type: 'circle'
                        }
                    });

                    this.updateLiveLabel(geometry, this.circleLabelText(radius, perimeter, areaConverted, this.state.currentLinearUnit, this.state.currentAreaUnit), 'polygon');
                } else {
                    this.setState({
                        liveMeasurement: {
                            value: this.areaLabelText(areaConverted, perimeter, this.state.currentAreaUnit, this.state.currentLinearUnit),
                            type: 'area'
                        }
                    });

                    this.updateLiveLabel(geometry, this.areaLabelText(areaConverted, perimeter, this.state.currentAreaUnit, this.state.currentLinearUnit), 'polygon');
                }
            } else if (geometryType === 'point') {
                const lonLat = this.convertToGeographic(geometry.x, geometry.y, geometry.spatialReference);
                const coordinates = {
                    x: geometry.x,
                    y: geometry.y,
                    lat: lonLat[1],
                    lon: lonLat[0],
                    spatialReference: geometry.spatialReference
                };
                this.updateLiveLabel(geometry, this.getPointLabelText(coordinates), 'point');
            }
        } catch (error) {
            // Ignore errors during live measurement
        }
    }

    updateLiveLabel(geometry: any, labelText: string, geometryType: string) {
        if (!this.labelLayer) return;

        const config = this.props.config || {};
        const showLiveLabels = config.showLiveLabels !== false;

        if (!showLiveLabels) return;

        // Clear all live labels completely before adding new one
        this.clearLiveLabel();

        let labelPoint;
        if (geometryType === 'point') {
            labelPoint = geometry;
        } else if (geometryType === 'polyline') {
            const midIndex = Math.floor(geometry.paths[0].length / 2);
            const midPoint = geometry.paths[0][midIndex];
            labelPoint = new this.Point({
                x: midPoint[0],
                y: midPoint[1],
                spatialReference: geometry.spatialReference
            });
        } else if (geometryType === 'polygon') {
            labelPoint = geometry.centroid;
        }

        // First segment of a line being drawn: run parallel to it and, with Offset Labels on, clear of it
        let liveAngle = 0;
        let liveVerticalAlignment: 'top' | 'bottom' | undefined;
        if (geometryType === 'polyline') {
            const livePlacement = this.getSimpleLineLabelPlacement(geometry);
            if (livePlacement) {
                labelPoint = livePlacement.point;
                liveAngle = livePlacement.angle;
                liveVerticalAlignment = livePlacement.verticalAlignment;
            }
        }

        const primaryColor = config.useColorPalette !== false
            ? (config.colorPalette1 || '#3b82f6')
            : (config.primaryColor || '#3b82f6');

        const textSymbol = new this.TextSymbol({
            text: labelText,
            color: config.labelColor || 'white',
            haloColor: config.labelHaloColor || primaryColor,
            haloSize: config.labelHaloSize ?? 2,
            font: {
                size: config.liveLabelFontSize || (geometryType === 'point' ? 10 : 14),
                family: config.labelFontFamily || 'Arial',
                weight: config.labelFontWeight || 'bold',
                style: config.labelFontStyle || 'normal'
            },
            angle: liveAngle,
            ...(liveVerticalAlignment ? { verticalAlignment: liveVerticalAlignment } : {}),
            yoffset: geometryType === 'point' ? -15 : 0
        });

        const labelGraphic = new this.Graphic({
            geometry: labelPoint,
            symbol: textSymbol,
            attributes: {
                isLiveLabel: true
            }
        });

        this.labelLayer.add(labelGraphic);
        this.setState({ liveLabelGraphic: labelGraphic });
    }

    clearLiveLabel() {
        if (!this.labelLayer) return;

        // Remove tracked live label graphic first
        if (this.state.liveLabelGraphic) {
            this.labelLayer.remove(this.state.liveLabelGraphic);
        }

        // Remove any labels marked as live labels (comprehensive cleanup)
        const liveLabels = this.labelLayer.graphics.filter(g =>
            g.attributes && g.attributes.isLiveLabel
        ).toArray();
        liveLabels.forEach(label => this.labelLayer.remove(label));

        // Clear state
        this.setState({ liveLabelGraphic: null });
    }

    handleGraphicUpdate(event: any) {
        // Find the measurement being updated
        const graphic = event.graphics && event.graphics[0];
        if (!graphic || !graphic.attributes || !graphic.attributes.measurementId) return;

        const measurementId = graphic.attributes.measurementId;
        const measurement = this.state.measurements.find(m => m.id === measurementId);

        if (measurement) {
            // Track which measurement is being edited
            if (this.state.editingMeasurementId !== measurementId) {
                this.setState({ editingMeasurementId: measurementId });
            }

            // Update label positions during drag/update
            this.updateMeasurementLabels(measurement, graphic.geometry);

            // Show live measurement during resize/move
            try {
                const geometry = graphic.geometry;
                if (geometry.type === 'polyline' && geometry.paths && geometry.paths[0] && geometry.paths[0].length > 1) {
                    const distance = this.measureLength(geometry, measurement.linearUnit);
                    this.setState({
                        liveMeasurement: {
                            value: `${this.formatMeasure(distance, measurement.linearUnit)}`,
                            type: 'distance'
                        }
                    });
                } else if (geometry.type === 'polygon' && geometry.rings && geometry.rings[0] && geometry.rings[0].length > 2) {
                    const areaConverted = this.measureArea(geometry, measurement.areaUnit);
                    this.setState({
                        liveMeasurement: {
                            value: `${this.formatMeasure(areaConverted, measurement.areaUnit)}`,
                            type: measurement.type === 'circle' ? 'circle' : measurement.type === 'triangle' ? 'triangle' : 'area'
                        }
                    });
                }
            } catch (error) {
                // Ignore errors during live measurement update
            }
        }
    }

    handleGraphicDelete(event: any) {
        const graphic = event.graphics && event.graphics[0];
        if (!graphic || !graphic.attributes || !graphic.attributes.measurementId) return;

        const measurementId = graphic.attributes.measurementId;
        const measurement = this.state.measurements.find(m => m.id === measurementId);

        if (!measurement) return;


        // Record this action in undo history BEFORE deleting
        this.recordAction({
            type: 'DELETE',
            measurement: measurement
        });

        // Remove all labels associated with this measurement
        const labelsToRemove = this.labelLayer.graphics.filter(g => {
            return g.attributes && g.attributes.measurementId === measurementId;
        });

        labelsToRemove.forEach(label => this.labelLayer.remove(label));

        // Update state to remove the measurement
        this.setState(prevState => ({
            measurements: prevState.measurements.filter(m => m.id !== measurementId),
            expandedMeasurements: new Set(
                Array.from(prevState.expandedMeasurements).filter(expId => expId !== measurementId)
            )
        }));
    }

    handleGraphicUpdateComplete(event: any) {
        const graphic = event.graphics && event.graphics[0];
        if (!graphic || !graphic.attributes || !graphic.attributes.measurementId) return;

        const measurementId = graphic.attributes.measurementId;
        const measurement = this.state.measurements.find(m => m.id === measurementId);

        if (!measurement) return;

        // Clear live measurement display and live label.
        // An edit started from this measurement's menu also leaves edit mode here (clicking off the
        // shape finishes it), so the banner and the menu do not keep saying it is still being edited.
        if (this.editMenuTargetId === measurementId) {
            this.editMenuTargetId = null;
            this.setState(prev => ({
                liveMeasurement: null,
                editingMeasurementId: null,
                currentTool: prev.currentTool === 'edit' ? null : prev.currentTool
            }));
        } else {
            this.setState(prev => ({
                liveMeasurement: null,
                editingMeasurementId: prev.editingMeasurementId === measurementId ? null : prev.editingMeasurementId
            }));
        }
        this.clearLiveLabel();

        // Recalculate measurements based on new geometry
        try {
            const updatedMeasurement = this.recalcMeasurementFromGeometry(measurement, graphic.geometry);

            // Record this action in undo history BEFORE updating state
            this.recordAction({
                type: 'MODIFY',
                measurement: updatedMeasurement,
                previousMeasurement: measurement  // Store the previous state
            });

            // Update state with new measurement
            this.setState(prevState => ({
                measurements: prevState.measurements.map(m =>
                    m.id === measurementId ? updatedMeasurement : m
                )
            }), () => this.refreshNearMeLocation(measurementId));

            // Update all labels for this measurement
            this.refreshSingleMeasurementLabels(updatedMeasurement);
        } catch (error) {
            this.beacon?.error(error, 'measure');
            console.error('Error updating measurement:', error);
        }
    }

    /**
     * Rebuild a measurement record (geojson, segments, totals) from a new geometry.
     * Shared by vertex editing and segment delete so both produce identical numbers.
     */
    recalcMeasurementFromGeometry(measurement: MeasurementRecord, geometry: any): MeasurementRecord {
        let updatedMeasurement = { ...measurement };
        updatedMeasurement.geometry = geometry;

        if (geometry.type === 'polyline') {
            const paths = geometry.paths[0];
            // Still build geojson for calculateSegments
            const coordinates = paths.map(p => {
                const lonLat = this.convertToGeographic(p[0], p[1], geometry.spatialReference);
                return [lonLat[0], lonLat[1]];
            });
            const geojson = turf.lineString(coordinates);
            updatedMeasurement.geojson = geojson;

            const isFreehand = measurement.label.includes('Freehand');
            const segments = this.calculateSegments(geojson, paths, geometry.spatialReference, false, isFreehand);

            // Geodesic length directly on raw JSAPI geometry - correct for any SR
            const totalDistance = this.measureLength(geometry, measurement.linearUnit);

            updatedMeasurement.segments = segments;
            updatedMeasurement.totalDistance = totalDistance;
        } else if (geometry.type === 'polygon') {
            const rings = geometry.rings[0];
            const coordinates = rings.map(p => {
                const lonLat = this.convertToGeographic(p[0], p[1], geometry.spatialReference);
                return [lonLat[0], lonLat[1]];
            });
            if (coordinates[0][0] !== coordinates[coordinates.length - 1][0] ||
                coordinates[0][1] !== coordinates[coordinates.length - 1][1]) {
                coordinates.push(coordinates[0]);
            }
            const geojson = turf.polygon([coordinates]);
            updatedMeasurement.geojson = geojson;

            // Geodesic area/perimeter directly on raw JSAPI geometry - correct for any SR
            const areaConverted = this.measureArea(geometry, this.state.currentAreaUnit);
            const perimeter = this.measureLength(geometry, measurement.linearUnit);
            const isFreehand = measurement.label.includes('Freehand');
            const perimeterLine = turf.polygonToLine(geojson);
            const segments = this.calculateSegments(perimeterLine, rings, geometry.spatialReference, true, isFreehand);

            if (measurement.type === 'circle') {
                const centerX = geometry.centroid.x;
                const centerY = geometry.centroid.y;
                const edgePoint = rings[0];
                const radius = this.measurePointDistance(centerX, centerY, edgePoint[0], edgePoint[1], geometry.spatialReference, measurement.linearUnit);
                const centerLonLat = this.convertToGeographic(centerX, centerY, geometry.spatialReference);

                updatedMeasurement.radius = radius;
                updatedMeasurement.totalArea = areaConverted;
                updatedMeasurement.perimeter = perimeter;
                updatedMeasurement.coordinates = {
                    x: centerX,
                    y: centerY,
                    lon: centerLonLat[0],
                    lat: centerLonLat[1],
                    spatialReference: geometry.spatialReference
                };
            } else {
                updatedMeasurement.segments = segments;
                updatedMeasurement.totalArea = areaConverted;
                updatedMeasurement.perimeter = perimeter;
            }
        } else if (geometry.type === 'point') {
            const lonLat = this.convertToGeographic(geometry.x, geometry.y, geometry.spatialReference);
            const geojson = turf.point([lonLat[0], lonLat[1]]);

            updatedMeasurement.geojson = geojson;
            updatedMeasurement.coordinates = {
                x: geometry.x,
                y: geometry.y,
                lon: lonLat[0],
                lat: lonLat[1],
                spatialReference: geometry.spatialReference
            };
        }

        return updatedMeasurement;
    }

    // ==================== Segment highlight and delete ====================

    /** Vertex list a segment index refers to: segment i runs from vertex i to vertex i + 1. */
    private segmentVertices(m: MeasurementRecord): number[][] | null {
        const g = m && m.geometry;
        if (!g) return null;
        if (g.type === 'polyline') return (g.paths && g.paths.length === 1) ? g.paths[0] : null;
        if (g.type === 'polygon') return (g.rings && g.rings.length === 1) ? g.rings[0] : null;
        return null;
    }

    /** A polygon ring without its repeated closing vertex. */
    private uniqueRingVertices(ring: number[][]): number[][] {
        const v = ring.map((pt: number[]) => pt.slice());
        if (v.length > 1) {
            const f = v[0];
            const l = v[v.length - 1];
            if (f[0] === l[0] && f[1] === l[1]) v.pop();
        }
        return v;
    }

    /** Draw one segment on the map so it stands out from the rest of the measurement. */
    showSegmentHighlight(measurementId: string, index: number) {
        if ((this.props.config || {}).enableSegmentHighlight === false) return;
        if (!this.highlightLayer || !this.Graphic || !this.Polyline || !this.Point) return;
        const m = this.state.measurements.find(x => x.id === measurementId);
        if (!m) return;
        const pts = this.segmentVertices(m);
        if (!pts || !pts[index] || !pts[index + 1]) return;
        try {
            const sr = m.geometry.spatialReference;
            const line = new this.Polyline({ paths: [[pts[index], pts[index + 1]]], spatialReference: sr });
            const mkPoint = (pt: number[]) => new this.Point({ x: pt[0], y: pt[1], spatialReference: sr });
            this.highlightLayer.removeAll();
            this.highlightLayer.addMany([
                new this.Graphic({
                    geometry: line,
                    symbol: new this.SimpleLineSymbol({ color: [255, 255, 255, 0.95], width: 10, cap: 'round', join: 'round' })
                }),
                new this.Graphic({
                    geometry: line,
                    symbol: new this.SimpleLineSymbol({ color: [255, 106, 0, 1], width: 5, cap: 'round', join: 'round' })
                }),
                new this.Graphic({
                    geometry: mkPoint(pts[index]),
                    symbol: new this.SimpleMarkerSymbol({ style: 'circle', size: 10, color: [255, 255, 255, 1], outline: { color: [255, 106, 0, 1], width: 2 } })
                }),
                new this.Graphic({
                    geometry: mkPoint(pts[index + 1]),
                    symbol: new this.SimpleMarkerSymbol({ style: 'circle', size: 10, color: [255, 106, 0, 1], outline: { color: [255, 255, 255, 1], width: 2 } })
                })
            ]);
        } catch (error) {
            this.beacon?.error(error, 'segment-highlight');
        }
    }

    /**
     * Remove the hover highlight. A clicked (pinned) segment stays lit unless dropPin is true,
     * which also forgets the pin.
     */
    clearSegmentHighlight(dropPin: boolean = false) {
        if (dropPin) {
            if (this.state.pinnedSegmentKey) this.setState({ pinnedSegmentKey: null });
            if (this.highlightLayer) this.highlightLayer.removeAll();
            return;
        }
        if (this.highlightLayer) this.highlightLayer.removeAll();
        const key = this.state.pinnedSegmentKey;
        if (key) {
            const at = key.lastIndexOf('|');
            this.showSegmentHighlight(key.slice(0, at), parseInt(key.slice(at + 1), 10));
        }
    }

    /** Click on a segment row: keep it lit on the map, and bring it into view if it is off screen. */
    toggleSegmentPin(measurementId: string, index: number) {
        if ((this.props.config || {}).enableSegmentHighlight === false) return;
        const key = `${measurementId}|${index}`;
        if (this.state.pinnedSegmentKey === key) {
            // Unpinned: the pointer is still over the row, so the hover highlight stays until it leaves.
            this.setState({ pinnedSegmentKey: null });
            return;
        }
        this.setState({ pinnedSegmentKey: key }, () => {
            this.showSegmentHighlight(measurementId, index);
            try {
                const m = this.state.measurements.find(x => x.id === measurementId);
                const pts = m ? this.segmentVertices(m) : null;
                const view = this.state.jimuMapView && this.state.jimuMapView.view;
                if (pts && pts[index] && pts[index + 1] && view && view.extent && this.Polyline) {
                    const line = new this.Polyline({ paths: [[pts[index], pts[index + 1]]], spatialReference: m.geometry.spatialReference });
                    if (!line.extent || !view.extent.contains(line.extent)) {
                        this.navigateTo(line, { duration: 300 });
                    }
                }
            } catch (_) { /* highlight still shows; panning is a convenience */ }
        });
    }

    /** True when a segment can be removed: lines keep at least 2 corners, shapes keep at least 3. */
    canDeleteSegment(m: MeasurementRecord): boolean {
        if ((this.props.config || {}).enableSegmentDelete === false) return false;
        if (!m || !m.graphic || !m.segments || m.segments.length === 0) return false;
        if (this.state.currentTool === 'edit') return false;
        const g = m.geometry;
        if (!g) return false;
        if (g.type === 'polyline') {
            return !!g.paths && g.paths.length === 1 && g.paths[0].length > 2;
        }
        if (g.type === 'polygon') {
            if (m.type === 'circle' || m.type === 'triangle') return false;
            return !!g.rings && g.rings.length === 1 && this.uniqueRingVertices(g.rings[0]).length > 3;
        }
        return false;
    }

    /**
     * Remove one segment from a drawn line or shape. The first or last segment of a line is
     * trimmed off. Any other segment loses its far-end corner, so its neighbors join up with a
     * straight segment. Totals, segments and labels are recalculated and the change is undoable.
     */
    deleteSegment(measurementId: string, segmentIndex: number) {
        const m = this.state.measurements.find(x => x.id === measurementId);
        if (!m || !this.canDeleteSegment(m)) return;
        const segment = m.segments[segmentIndex];
        if (!segment) return;

        try {
            const g = m.geometry;
            let newGeometry: any;
            if (g.type === 'polyline') {
                const path = g.paths[0].map((pt: number[]) => pt.slice());
                path.splice(segmentIndex === 0 ? 0 : segmentIndex + 1, 1);
                newGeometry = new this.Polyline({ paths: [path], spatialReference: g.spatialReference });
            } else {
                const ring = this.uniqueRingVertices(g.rings[0]);
                ring.splice((segmentIndex + 1) % ring.length, 1);
                ring.push(ring[0].slice());
                newGeometry = new this.Polygon({ rings: [ring], spatialReference: g.spatialReference });
            }

            // New graphic, so the old one (old shape) stays intact for undo.
            const newGraphic = m.graphic.clone();
            newGraphic.geometry = newGeometry;
            const updated = this.recalcMeasurementFromGeometry(m, newGeometry);
            updated.graphic = newGraphic;

            this.sketchLayer.remove(m.graphic);
            this.sketchLayer.add(newGraphic);

            const action: HistoryAction = { type: 'MODIFY', measurement: updated, previousMeasurement: m };
            this.recordAction(action);
            this._statsCache = null;
            this.clearSegmentHighlight(true);

            this.setState(prevState => ({
                measurements: prevState.measurements.map(x => x.id === measurementId ? updated : x),
                undoToast: { message: __t('removedSegmentFrom', { segment: String(segment.label), name: String(m.label) }), action }
            }), () => {
                this.refreshSingleMeasurementLabels(updated);
                this.refreshNearMeLocation(measurementId);
            });

            if (this.deleteToastTimer) clearTimeout(this.deleteToastTimer);
            this.deleteToastTimer = setTimeout(() => {
                this.safeSetState({ undoToast: null });
                this.deleteToastTimer = null;
            }, 6000);

            this.beacon?.action('segment-delete');
        } catch (error) {
            this.beacon?.error(error, 'segment-delete');
            console.error('Error deleting segment:', error);
        }
    }

    updateMeasurementLabels(measurement: MeasurementRecord, geometry: any) {
        // Remove existing labels for this measurement
        const labelsToUpdate = this.labelLayer.graphics.filter(g =>
            g.attributes && g.attributes.measurementId === measurement.id
        );

        labelsToUpdate.forEach(label => {
            const labelType = label.attributes.labelType;

            if (labelType === 'main') {
                // Update main label position and text
                let labelText = '';
                let labelPoint;

                if (geometry.type === 'point') {
                    labelPoint = geometry;
                    const lonLat = this.convertToGeographic(geometry.x, geometry.y, geometry.spatialReference);
                    const coordinates = {
                        x: geometry.x,
                        y: geometry.y,
                        lat: lonLat[1],
                        lon: lonLat[0],
                        spatialReference: geometry.spatialReference
                    };
                    labelText = this.getPointLabelText(coordinates);
                } else if (geometry.type === 'polyline') {
                    const midIndex = Math.floor(geometry.paths[0].length / 2);
                    const midPoint = geometry.paths[0][midIndex];
                    labelPoint = new this.Point({
                        x: midPoint[0],
                        y: midPoint[1],
                        spatialReference: geometry.spatialReference
                    });

                    // Recalculate distance
                    const distance = this.measureLength(geometry, measurement.linearUnit);
                    labelText = this.distanceLabelText(distance, measurement.linearUnit);
                } else if (geometry.type === 'polygon') {
                    labelPoint = geometry.centroid;

                    // Geodesic area/perimeter directly on raw JSAPI geometry
                    const areaConverted = this.measureArea(geometry, measurement.areaUnit);
                    const perimeter = this.measureLength(geometry, measurement.linearUnit);

                    if (measurement.type === 'circle') {
                        const rings = geometry.rings[0];
                        const centerX = geometry.centroid.x;
                        const centerY = geometry.centroid.y;
                        const edgePoint = rings[0];
                        const radius = this.measurePointDistance(centerX, centerY, edgePoint[0], edgePoint[1], geometry.spatialReference, measurement.linearUnit);
                        labelText = this.circleLabelText(radius, perimeter, areaConverted, measurement.linearUnit, measurement.areaUnit);
                    } else {
                        labelText = this.areaLabelText(areaConverted, perimeter, measurement.areaUnit, measurement.linearUnit);
                    }
                }

                // Lines: keep the label parallel to the line and clear of it
                const dragPlacement = this.getLineLabelPlacement(geometry);
                if (dragPlacement) labelPoint = dragPlacement.point;

                label.geometry = labelPoint;
                label.symbol = new this.TextSymbol({
                    text: labelText,
                    color: (this.props.config || {}).labelColor || 'white',
                    haloColor: (this.props.config || {}).labelHaloColor || measurement.color,
                    haloSize: (this.props.config || {}).labelHaloSize ?? 2,
                    font: {
                        size: (this.props.config || {}).labelFontSize || (geometry.type === 'point' ? 10 : 12),
                        family: (this.props.config || {}).labelFontFamily || 'Arial',
                        weight: (this.props.config || {}).labelFontWeight || 'bold',
                        style: (this.props.config || {}).labelFontStyle || 'normal'
                    },
                    ...(dragPlacement ? { angle: dragPlacement.angle } : {}),
                    ...(dragPlacement && dragPlacement.verticalAlignment ? { verticalAlignment: dragPlacement.verticalAlignment } : {}),
                    yoffset: geometry.type === 'point' ? -15 : 0
                });
            } else if (labelType === 'segment' && measurement.segments && measurement.type !== 'circle') {
                // Update segment label positions and values
                const segmentId = label.attributes.segmentId;
                const segmentIndex = measurement.segments.findIndex(s => s.id === segmentId);

                if (segmentIndex >= 0) {
                    const startCoords = geometry.type === 'polyline'
                        ? geometry.paths[0][segmentIndex]
                        : geometry.rings[0][segmentIndex];
                    const endCoords = geometry.type === 'polyline'
                        ? geometry.paths[0][segmentIndex + 1]
                        : geometry.rings[0][segmentIndex + 1];

                    if (startCoords && endCoords) {
                        const midX = (startCoords[0] + endCoords[0]) / 2;
                        const midY = (startCoords[1] + endCoords[1]) / 2;

                        const labelPoint = new this.Point({
                            x: midX,
                            y: midY,
                            spatialReference: geometry.spatialReference
                        });

                        // Recalculate segment distance geodesically
                        const distance = this.measurePointDistance(
                            startCoords[0], startCoords[1],
                            endCoords[0], endCoords[1],
                            geometry.spatialReference,
                            measurement.linearUnit
                        );

                        const segmentLabel = measurement.type === 'distance'
                            ? `${__tc((this.props.config || {}).segmentLabelPrefix, 'segment')} ${segmentIndex + 1}`
                            : `${__tc((this.props.config || {}).edgeLabelPrefix, 'edge')} ${segmentIndex + 1}`;
                        const segPlacement = this.getSegmentLabelPlacement(geometry, startCoords, endCoords);

                        label.geometry = segPlacement.point;
                        label.symbol = new this.TextSymbol({
                            text: __t('fieldValue', { label: segmentLabel, value: `${this.formatMeasure(distance, measurement.linearUnit)}` }),
                            color: (this.props.config || {}).segmentLabelColor || (this.props.config || {}).labelColor || 'white',
                            haloColor: (this.props.config || {}).segmentLabelHaloColor || (this.props.config || {}).labelHaloColor || measurement.color,
                            haloSize: (this.props.config || {}).segmentLabelHaloSize ?? (this.props.config || {}).labelHaloSize ?? 1.5,
                            font: {
                                size: (this.props.config || {}).segmentLabelFontSize || 10,
                                family: (this.props.config || {}).segmentLabelFontFamily || 'Arial',
                                weight: (this.props.config || {}).segmentLabelFontWeight || 'normal',
                                style: (this.props.config || {}).segmentLabelFontStyle || 'normal'
                            },
                            angle: segPlacement.angle,
                            ...(segPlacement.verticalAlignment ? { verticalAlignment: segPlacement.verticalAlignment } : {})
                        });
                    }
                }
            }
        });
    }

    refreshSingleMeasurementLabels(measurement: MeasurementRecord) {
        // Remove all existing labels for this measurement
        const labelsToRemove = this.labelLayer.graphics.filter(g =>
            g.attributes && g.attributes.measurementId === measurement.id
        );
        labelsToRemove.forEach(label => this.labelLayer.remove(label));

        // Add new labels with updated measurements
        this.addMeasurementLabel(measurement.geometry, measurement);
    }

    createMeasurement(graphic: any) {
        const measurementId = `measurement-${Date.now()}-${Math.random()}`;
        // Color picking: prefer the first palette color not currently in use, so
        // colors don't drift unpredictably after deletions. Fall back to the old
        // count-based rotation if every palette color is already used.
        const usedColors = new Set(this.state.measurements.map(m => m.color));
        const color = (this.colorPalette || []).find(c => !usedColors.has(c)) || this.colorPalette[this.measurementCount % this.colorPalette.length];
        this.measurementCount++;

        graphic.symbol = this.createSymbol(graphic.geometry.type, color);
        graphic.attributes = {
            measurementId: measurementId
        };

        let geojson;
        let measurement: MeasurementRecord;

        if (graphic.geometry.type === 'point') {
            const lonLat = this.convertToGeographic(graphic.geometry.x, graphic.geometry.y, graphic.geometry.spatialReference);
            geojson = turf.point([lonLat[0], lonLat[1]]);

            measurement = {
                id: measurementId,
                type: 'point',
                timestamp: new Date(),
                segments: [],
                coordinates: {
                    x: graphic.geometry.x,
                    y: graphic.geometry.y,
                    lon: lonLat[0],
                    lat: lonLat[1],
                    spatialReference: graphic.geometry.spatialReference
                },
                linearUnit: this.state.currentLinearUnit,
                areaUnit: this.state.currentAreaUnit,
                label: __t("pointMeasurementCount", { measurementCount: this.measurementCount }),
                geometry: graphic.geometry,
                geojson: geojson,
                graphic: graphic,
                color: color
            };
        } else if (graphic.geometry.type === 'polyline') {
            const paths = graphic.geometry.paths[0];

            // Validate geometry has sufficient points
            if (!paths || paths.length < 2) {
                console.error('Invalid polyline geometry: insufficient points');
                return;
            }

            // Build geojson for segment labeling (still needed for calculateSegments)
            const coordinates = paths.map(p => {
                const lonLat = this.convertToGeographic(p[0], p[1], graphic.geometry.spatialReference);
                return [lonLat[0], lonLat[1]];
            });
            geojson = turf.lineString(coordinates);

            const isFreehand = this.state.currentTool === 'freehand-polyline';
            const segments = this.calculateSegments(geojson, paths, graphic.geometry.spatialReference, false, isFreehand);

            // Use geodesic measurement directly on raw JSAPI geometry - works for any SR
            const totalDistance = this.measureLength(graphic.geometry, this.state.currentLinearUnit);

            const labelPrefix = isFreehand ? 'Freehand Line' : 'Line';

            measurement = {
                id: measurementId,
                type: 'distance',
                timestamp: new Date(),
                segments: segments,
                totalDistance: totalDistance,
                linearUnit: this.state.currentLinearUnit,
                areaUnit: this.state.currentAreaUnit,
                label: `${labelPrefix} ${this.measurementCount}`,
                geometry: graphic.geometry,
                geojson: geojson,
                graphic: graphic,
                color: color
            };
        } else if (graphic.geometry.type === 'polygon') {
            const rings = graphic.geometry.rings[0];

            // Validate geometry has sufficient points (4 points minimum for closed polygon)
            if (!rings || rings.length < 4) {
                console.error('Invalid polygon geometry: insufficient points (need at least 4 for closed polygon)');
                return;
            }

            // Build geojson for segment labeling (calculateSegments still needs it)
            const coordinates = rings.map(p => {
                const lonLat = this.convertToGeographic(p[0], p[1], graphic.geometry.spatialReference);
                return [lonLat[0], lonLat[1]];
            });
            if (coordinates[0][0] !== coordinates[coordinates.length - 1][0] ||
                coordinates[0][1] !== coordinates[coordinates.length - 1][1]) {
                coordinates.push(coordinates[0]);
            }
            geojson = turf.polygon([coordinates]);

            // Use geodesic measurement directly on raw JSAPI geometry - works for any SR
            const areaConverted = this.measureArea(graphic.geometry, this.state.currentAreaUnit);
            const perimeter = this.measureLength(graphic.geometry, this.state.currentLinearUnit);

            // Build a line from polygon rings for calculateSegments
            const perimeterLine = turf.polygonToLine(geojson);
            const isFreehand = this.state.currentTool === 'freehand-polygon';
            const segments = this.calculateSegments(perimeterLine, rings, graphic.geometry.spatialReference, true, isFreehand);

            if (this.state.currentTool === 'circle') {
                const centerX = graphic.geometry.centroid.x;
                const centerY = graphic.geometry.centroid.y;
                const edgePoint = rings[0];
                const radius = this.measurePointDistance(centerX, centerY, edgePoint[0], edgePoint[1], graphic.geometry.spatialReference, this.state.currentLinearUnit);
                const centerLonLat = this.convertToGeographic(centerX, centerY, graphic.geometry.spatialReference);

                measurement = {
                    id: measurementId,
                    type: 'circle',
                    timestamp: new Date(),
                    segments: [],
                    totalArea: areaConverted,
                    perimeter: perimeter,
                    radius: radius,
                    coordinates: {
                        x: centerX,
                        y: centerY,
                        lon: centerLonLat[0],
                        lat: centerLonLat[1],
                        spatialReference: graphic.geometry.spatialReference
                    },
                    linearUnit: this.state.currentLinearUnit,
                    areaUnit: this.state.currentAreaUnit,
                    label: __t("circleMeasurementCount", { measurementCount: this.measurementCount }),
                    geometry: graphic.geometry,
                    geojson: geojson,
                    graphic: graphic,
                    color: color
                };
            } else if (this.state.currentTool === 'triangle') {
                // For equilateral triangle, calculate side length
                const sideLength = segments.length > 0 ? segments[0].distance : 0;

                measurement = {
                    id: measurementId,
                    type: 'triangle',
                    timestamp: new Date(),
                    segments: segments,
                    totalArea: areaConverted,
                    perimeter: perimeter,
                    sideLength: sideLength,
                    linearUnit: this.state.currentLinearUnit,
                    areaUnit: this.state.currentAreaUnit,
                    label: __t("triangleMeasurementCount", { measurementCount: this.measurementCount }),
                    geometry: graphic.geometry,
                    geojson: geojson,
                    graphic: graphic,
                    color: color
                };
            } else {
                const labelPrefix = this.state.currentTool === 'freehand-polygon' ? 'Freehand Area' :
                    this.state.currentTool === 'rectangle' ? 'Rectangle' : 'Area';

                measurement = {
                    id: measurementId,
                    type: 'area',
                    timestamp: new Date(),
                    segments: segments,
                    totalArea: areaConverted,
                    perimeter: perimeter,
                    linearUnit: this.state.currentLinearUnit,
                    areaUnit: this.state.currentAreaUnit,
                    label: `${labelPrefix} ${this.measurementCount}`,
                    geometry: graphic.geometry,
                    geojson: geojson,
                    graphic: graphic,
                    color: color
                };
            }
        }

        this.setState(prevState => ({
            measurements: [...prevState.measurements, measurement]
        }), () => {
            // Record this action in undo history
            this.recordAction({
                type: 'ADD',
                measurement: measurement
            });
        });

        this.addMeasurementLabel(graphic.geometry, measurement);
    }

    calculateSegments(geojson: any, originalPaths: any[], spatialReference: any, isPolygon: boolean = false, isFreehand: boolean = false): SegmentRecord[] {
        const coordinates = geojson.geometry.coordinates;
        const segments: SegmentRecord[] = [];

        // Check if segment labeling is enabled
        const config = this.props.config || {};
        const enableSegmentLabeling = config.enableSegmentLabeling !== false;

        // Skip segment calculation if disabled
        if (!enableSegmentLabeling) {
            return segments;
        }

        // For freehand tools, skip segment calculation to avoid overcrowding
        if (isFreehand) {
            return segments;
        }

        // Get segment label prefix from config
        const segmentLabelPrefix = __tc(config.segmentLabelPrefix, "segment");
        const edgeLabelPrefix = __tc(config.edgeLabelPrefix, "edge");

        for (let i = 0; i < coordinates.length - 1; i++) {
            // Get original x/y from paths
            const startX = originalPaths[i][0];
            const startY = originalPaths[i][1];
            const endX = originalPaths[i + 1][0];
            const endY = originalPaths[i + 1][1];

            // Geodesic segment distance - correct for any spatial reference
            const distance = this.measurePointDistance(startX, startY, endX, endY, spatialReference, this.state.currentLinearUnit);

            segments.push({
                id: `segment-${i}`,
                distance: distance,
                startPoint: {
                    x: startX,
                    y: startY,
                    lon: coordinates[i][0],
                    lat: coordinates[i][1]
                },
                endPoint: {
                    x: endX,
                    y: endY,
                    lon: coordinates[i + 1][0],
                    lat: coordinates[i + 1][1]
                },
                label: isPolygon ? `${edgeLabelPrefix} ${i + 1}` : `${segmentLabelPrefix} ${i + 1}`,
                spatialReference: spatialReference
            });
        }

        return segments;
    }

    // ==================== Custom Unit Helpers ====================

    /**
     * Get custom linear units from config
     */
    getCustomLinearUnits(): Array<{ name: string; label: string; toMeters: number; addToDropdown: boolean }> {
        const config = this.props.config || {};
        return (config.customLinearUnits || []).filter((u: any) => u && u.name && u.toMeters);
    }

    /**
     * Get custom area units from config
     */
    getCustomAreaUnits(): Array<{ name: string; label: string; toSquareMeters: number; addToDropdown: boolean }> {
        const config = this.props.config || {};
        return (config.customAreaUnits || []).filter((u: any) => u && u.name && u.toSquareMeters);
    }

    /**
     * Check if a linear unit is a custom (non-turf) unit
     */
    isCustomLinearUnit(unit: string): boolean {
        return this.getCustomLinearUnits().some(u => u.name === unit);
    }

    /**
     * Check if an area unit is a custom (non-turf) unit
     */
    isCustomAreaUnit(unit: string): boolean {
        return this.getCustomAreaUnits().some(u => u.name === unit);
    }

    /**
     * Get the meters conversion factor for a custom linear unit
     */
    getCustomLinearFactor(unit: string): number {
        const custom = this.getCustomLinearUnits().find(u => u.name === unit);
        return custom ? custom.toMeters : 1;
    }

    /**
     * Get the square meters conversion factor for a custom area unit
     */
    getCustomAreaFactor(unit: string): number {
        const custom = this.getCustomAreaUnits().find(u => u.name === unit);
        return custom ? custom.toSquareMeters : 1;
    }

    /**
     * Get a human-readable display label for any unit (standard or custom)
     */
    getUnitDisplayLabel(unit: string): string {
        // Check custom linear units
        const customLinear = this.getCustomLinearUnits().find(u => u.name === unit);
        if (customLinear) return customLinear.label;

        // Check custom area units
        const customArea = this.getCustomAreaUnits().find(u => u.name === unit);
        if (customArea) return customArea.label;

        // Standard unit label mapping
        const standardLabels: Record<string, string> = {
            'miles': 'Miles', 'kilometers': 'Kilometers', 'meters': 'Meters',
            'feet': 'Feet', 'yards': 'Yards', 'nauticalmiles': 'Nautical Miles',
            'nautical-miles': 'Nautical Miles', 'inches': 'Inches',
            'centimeters': 'Centimeters',
            'square-meters': 'Square Meters', 'square-kilometers': 'Square Kilometers',
            'square-feet': 'Square Feet', 'square-miles': 'Square Miles',
            'acres': 'Acres', 'hectares': 'Hectares'
        };
        return standardLabels[unit] || unit;
    }

    /**
     * Load the geometry operators that replace geometryEngine. Function names are
     * feature-detected: Maps SDK 5.2 adds geodeticLengthExecute(), lengthExecute() and
     * areaExecute() and deprecates execute() on those operators; older 5.x builds only
     * have execute(). Geodetic operators also need load() before first use.
     */
    async loadGeometryOperators(): Promise<void> {
        const specs: Array<[keyof EnhancedMeasurement['geomOps'], string, string]> = [
            ['geodeticLength', 'esri/geometry/operators/geodeticLengthOperator', 'geodeticLength'],
            ['geodeticArea', 'esri/geometry/operators/geodeticAreaOperator', 'geodeticArea'],
            ['planarLength', 'esri/geometry/operators/lengthOperator', 'length'],
            ['planarArea', 'esri/geometry/operators/areaOperator', 'area']
        ];
        await Promise.all(specs.map(async ([slot, path, prefix]) => {
            try {
                const [mod] = await loadArcGISJSAPIModules([path]);
                const op: any = mod && (mod.default && typeof mod.default === 'object' ? mod.default : mod);
                if (!op) return;
                const exec = typeof op[`${prefix}Execute`] === 'function' ? op[`${prefix}Execute`] : op.execute;
                if (typeof exec !== 'function') return;
                const isLoaded = typeof op[`${prefix}IsLoaded`] === 'function' ? op[`${prefix}IsLoaded`] : op.isLoaded;
                const load = typeof op[`${prefix}Load`] === 'function' ? op[`${prefix}Load`] : op.load;
                if (typeof isLoaded === 'function' && !isLoaded.call(op) && typeof load === 'function') {
                    await load.call(op);
                }
                if (!this._isMounted) return;
                this.geomOps[slot] = (g: any, o?: any) => exec.call(op, g, o);
            } catch (_) {
                // Not available here (local dev without WASM, or an older SDK). turf fallback is used.
            }
        }));
    }

    /** True for a projected SR other than Web Mercator (State Plane, UTM and the like). */
    isLocalProjectedSR(sr: any): boolean {
        return !!sr && !sr.isGeographic && !sr.isWebMercator;
    }

    /** Meters to the widget unit (standard or custom). */
    metersToLinearUnit(meters: number, unit: string): number {
        if (this.isCustomLinearUnit(unit)) return meters / this.getCustomLinearFactor(unit);
        const turfUnit = unit === 'nautical-miles' || unit === 'nauticalMiles' ? 'nauticalmiles' : unit;
        return turf.convertLength(meters, 'meters' as any, turfUnit as any);
    }

    /** Square meters to the widget area unit (standard or custom). */
    squareMetersToAreaUnit(sqm: number, unit: string): number {
        if (this.isCustomAreaUnit(unit)) return sqm / this.getCustomAreaFactor(unit);
        return this.convertArea(sqm, 'square-meters', unit);
    }

    /** Run one geometry operator and return a finite, non-negative number, or null. */
    runGeomOp(slot: keyof EnhancedMeasurement['geomOps'], geometry: any, options: any): number | null {
        const fn = this.geomOps[slot];
        if (!fn) return null;
        try {
            const v = Math.abs(Number(fn(geometry, options)));
            return isFinite(v) ? v : null;
        } catch (_) {
            return null;
        }
    }

    /**
     * Measure length of a JSAPI geometry in the requested unit.
     *
     * Strategy (handles ANY coordinate system):
     * 1. Local projected SR (State Plane, UTM): planar length (lengthOperator). Same
     *    result as before, when geometryEngine.geodesicLength refused these SRs.
     * 2. Geodetic length (geodeticLengthOperator) for Web Mercator and geographic SRs,
     *    and as the backup for a projected SR.
     * 3. turf on longitude/latitude (convertToGeographic, which works without the
     *    projection engine). Used in local dev when the operators cannot load.
     */
    measureLength(jsapiGeometry: any, unit: string): number {
        try {
            if (!jsapiGeometry) return 0;
            const sr = jsapiGeometry.spatialReference;

            if (this.isLocalProjectedSR(sr)) {
                const planar = this.runGeomOp('planarLength', jsapiGeometry, { unit: 'meters' });
                if (planar !== null) return this.metersToLinearUnit(planar, unit);
            }

            const geodetic = this.runGeomOp('geodeticLength', jsapiGeometry, { unit: 'meters' });
            if (geodetic !== null) return this.metersToLinearUnit(geodetic, unit);

            // Fallback: longitude/latitude → turf (geodesic)
            if (jsapiGeometry.type === 'polyline' && jsapiGeometry.paths?.[0]) {
                const coords = jsapiGeometry.paths[0].map((p: number[]) =>
                    this.convertToGeographic(p[0], p[1], sr)
                );
                if (coords.length >= 2) return this.turfLength(turf.lineString(coords), unit);
            }
            if (jsapiGeometry.type === 'polygon' && jsapiGeometry.rings?.[0]) {
                const coords = jsapiGeometry.rings[0].map((p: number[]) =>
                    this.convertToGeographic(p[0], p[1], sr)
                );
                if (coords.length < 3) return 0;
                if (coords[0][0] !== coords[coords.length - 1][0] || coords[0][1] !== coords[coords.length - 1][1]) {
                    coords.push(coords[0]);
                }
                return this.turfLength(turf.polygonToLine(turf.polygon([coords])), unit);
            }
            return 0;
        } catch (e) {
            return 0;
        }
    }

    /**
     * Measure area of a JSAPI polygon in the requested unit.
     * Same strategy as measureLength: planar for a local projected SR, geodetic
     * otherwise, turf when the operators are not available.
     */
    measureArea(jsapiGeometry: any, unit: string): number {
        try {
            if (!jsapiGeometry || jsapiGeometry.type !== 'polygon') return 0;
            if (!jsapiGeometry.rings?.[0] || jsapiGeometry.rings[0].length < 3) return 0;
            const sr = jsapiGeometry.spatialReference;

            if (this.isLocalProjectedSR(sr)) {
                const planar = this.runGeomOp('planarArea', jsapiGeometry, { unit: 'square-meters' });
                if (planar !== null) return this.squareMetersToAreaUnit(planar, unit);
            }

            const geodetic = this.runGeomOp('geodeticArea', jsapiGeometry, { unit: 'square-meters' });
            if (geodetic !== null) return this.squareMetersToAreaUnit(geodetic, unit);

            // Fallback: turf on longitude/latitude
            const coords = jsapiGeometry.rings[0].map((p: number[]) =>
                this.convertToGeographic(p[0], p[1], sr)
            );
            if (coords[0][0] !== coords[coords.length - 1][0] || coords[0][1] !== coords[coords.length - 1][1]) {
                coords.push(coords[0]);
            }
            const sqm = turf.area(turf.polygon([coords]));
            return this.squareMetersToAreaUnit(sqm, unit);
        } catch (e) {
            return 0;
        }
    }

    /**
     * Measure distance between two XY points in any SR.
     * Builds a 2-point Polyline and delegates to measureLength.
     */
    measurePointDistance(x1: number, y1: number, x2: number, y2: number, spatialReference: any, unit: string): number {
        try {
            if (this.Polyline) {
                const line = new this.Polyline({
                    paths: [[[x1, y1], [x2, y2]]],
                    spatialReference: spatialReference
                });
                return this.measureLength(line, unit);
            }
            // No Polyline class yet — fall back to coordinate conversion
            const ll1 = this.convertToGeographic(x1, y1, spatialReference);
            const ll2 = this.convertToGeographic(x2, y2, spatialReference);
            return this.turfDistance(turf.point(ll1), turf.point(ll2), unit);
        } catch (e) {
            return 0;
        }
    }

    /**
     * Wrapper for turf.length that handles custom units.
     * If the unit is custom, calculates in meters then converts.
     */
    turfLength(geojson: any, unit: string): number {
        try {
            if (this.isCustomLinearUnit(unit)) {
                const meters = turf.length(geojson, { units: 'meters' as any });
                return meters / this.getCustomLinearFactor(unit);
            }
            return turf.length(geojson, { units: unit as any });
        } catch (e) {
            return 0;
        }
    }

    /**
     * Wrapper for turf.distance that handles custom units.
     * If the unit is custom, calculates in meters then converts.
     */
    turfDistance(from: any, to: any, unit: string): number {
        try {
            if (this.isCustomLinearUnit(unit)) {
                const meters = turf.distance(from, to, { units: 'meters' as any });
                return meters / this.getCustomLinearFactor(unit);
            }
            return turf.distance(from, to, { units: unit as any });
        } catch (e) {
            return 0;
        }
    }

    /**
     * Wrapper for turf.convertLength that handles custom units.
     * Converts through meters as an intermediate when custom units are involved.
     */
    convertLinearValue(value: number, fromUnit: string, toUnit: string): number {
        if (value === undefined || value === null || isNaN(value)) return 0;

        const fromIsCustom = this.isCustomLinearUnit(fromUnit);
        const toIsCustom = this.isCustomLinearUnit(toUnit);

        try {
            if (fromIsCustom && toIsCustom) {
                // Both custom: convert from -> meters -> to
                const meters = value * this.getCustomLinearFactor(fromUnit);
                return meters / this.getCustomLinearFactor(toUnit);
            } else if (fromIsCustom) {
                // Custom -> standard: convert to meters first, then use turf
                const meters = value * this.getCustomLinearFactor(fromUnit);
                return turf.convertLength(meters, 'meters' as any, toUnit as any);
            } else if (toIsCustom) {
                // Standard -> custom: convert to meters via turf, then to custom
                const meters = turf.convertLength(value, fromUnit as any, 'meters' as any);
                return meters / this.getCustomLinearFactor(toUnit);
            } else {
                // Both standard: use turf directly
                return turf.convertLength(value, fromUnit as any, toUnit as any);
            }
        } catch (e) {
            console.error('convertLinearValue error:', e);
            return 0;
        }
    }

    // ==================== End Custom Unit Helpers ====================

    convertArea(value: number, fromUnit: string, toUnit: string): number {
        // Validate input - only check for NaN/undefined, not zero
        if (value === undefined || value === null || isNaN(value)) {
            return 0;
        }

        // Normalize unit names - remove 'square-' or 'square ' prefix and handle hyphens
        const normalizeUnit = (unit: string): string => {
            if (!unit) return '';
            return unit.toLowerCase()
                .replace(/^square[-\s]*/i, '')  // Remove 'square-' or 'square ' prefix
                .replace(/[-\s]/g, '');          // Remove hyphens and spaces
        };

        const normalizedFromUnit = normalizeUnit(fromUnit);
        const normalizedToUnit = normalizeUnit(toUnit);

        // Build conversion factors including standard and custom area units
        const conversionFactors: Record<string, number> = {
            'meters': 1,
            'kilometers': 0.000001,
            'feet': 10.7639,
            'yards': 1.19599,
            'miles': 3.861e-7,
            'acres': 0.000247105,
            'hectares': 0.0001
        };

        // Add custom area units to conversion factors
        for (const customUnit of this.getCustomAreaUnits()) {
            const normalizedName = normalizeUnit(customUnit.name);
            conversionFactors[normalizedName] = 1 / customUnit.toSquareMeters;
        }

        // Validate units exist
        if (!conversionFactors[normalizedFromUnit] && conversionFactors[normalizedFromUnit] !== 0) {
            // Try matching by exact custom name
            const fromCustom = this.getCustomAreaUnits().find(u => u.name === fromUnit);
            if (fromCustom) {
                conversionFactors[normalizedFromUnit] = 1 / fromCustom.toSquareMeters;
            }
        }
        if (!conversionFactors[normalizedToUnit] && conversionFactors[normalizedToUnit] !== 0) {
            const toCustom = this.getCustomAreaUnits().find(u => u.name === toUnit);
            if (toCustom) {
                conversionFactors[normalizedToUnit] = 1 / toCustom.toSquareMeters;
            }
        }

        if (conversionFactors[normalizedFromUnit] === undefined || conversionFactors[normalizedToUnit] === undefined) {
            console.error('Invalid unit conversion:', fromUnit, toUnit, '(normalized:', normalizedFromUnit, normalizedToUnit, ')');
            return 0;
        }

        const metersValue = value / conversionFactors[normalizedFromUnit];
        const result = metersValue * conversionFactors[normalizedToUnit];

        return isNaN(result) ? 0 : result;
    }

    convertAllMeasurementsToNewLinearUnit(newUnit: string) {
        const updatedMeasurements = this.state.measurements.map(measurement => {
            const updatedMeasurement = { ...measurement };

            // Convert linear measurements using custom-unit-aware converter
            if (measurement.totalDistance !== undefined) {
                updatedMeasurement.totalDistance = this.convertLinearValue(
                    measurement.totalDistance,
                    measurement.linearUnit,
                    newUnit
                );
            }

            if (measurement.perimeter !== undefined) {
                updatedMeasurement.perimeter = this.convertLinearValue(
                    measurement.perimeter,
                    measurement.linearUnit,
                    newUnit
                );
            }

            if (measurement.radius !== undefined) {
                updatedMeasurement.radius = this.convertLinearValue(
                    measurement.radius,
                    measurement.linearUnit,
                    newUnit
                );
            }

            if (measurement.sideLength !== undefined) {
                updatedMeasurement.sideLength = this.convertLinearValue(
                    measurement.sideLength,
                    measurement.linearUnit,
                    newUnit
                );
            }

            // Convert segment distances
            if (measurement.segments && measurement.segments.length > 0) {
                updatedMeasurement.segments = measurement.segments.map(segment => ({
                    ...segment,
                    distance: this.convertLinearValue(
                        segment.distance,
                        measurement.linearUnit,
                        newUnit
                    )
                }));
            }

            updatedMeasurement.linearUnit = newUnit;
            return updatedMeasurement;
        });

        this.setState({ measurements: updatedMeasurements }, () => {
            this.updateAllMeasurementLabels();
        });
    }

    convertAllMeasurementsToNewAreaUnit(newUnit: string) {
        const updatedMeasurements = this.state.measurements.map(measurement => {
            const updatedMeasurement = { ...measurement };

            // Convert area measurements
            if (measurement.totalArea !== undefined) {
                updatedMeasurement.totalArea = this.convertArea(
                    measurement.totalArea,
                    measurement.areaUnit,
                    newUnit
                );
            }

            updatedMeasurement.areaUnit = newUnit;
            return updatedMeasurement;
        });

        this.setState({ measurements: updatedMeasurements }, () => {
            this.updateAllMeasurementLabels();
        });
    }

    updateAllMeasurementLabels() {
        if (!this.labelLayer) return;

        // Remove all existing label graphics
        this.labelLayer.removeAll();

        // Recreate labels for all measurements using their stored geometry
        this.state.measurements.forEach(measurement => {
            if (measurement.geometry) {
                this.addMeasurementLabel(measurement.geometry, measurement);
            }
        });
    }

    createSymbol(geometryType: string, color: string) {
        const config = this.props.config || {};

        if (geometryType === 'point') {
            return new this.SimpleMarkerSymbol({
                color: color,
                size: config.pointSize || 10,
                outline: {
                    color: config.pointOutlineColor || 'white',
                    width: config.pointOutlineWidth ?? 2
                }
            });
        } else if (geometryType === 'polyline') {
            return new this.SimpleLineSymbol({
                color: color,
                width: config.lineWidth || 3
            });
        } else if (geometryType === 'polygon') {
            return new this.SimpleFillSymbol({
                color: [
                    parseInt(color.slice(1, 3), 16),
                    parseInt(color.slice(3, 5), 16),
                    parseInt(color.slice(5, 7), 16),
                    config.fillOpacity ?? 0.3
                ],
                outline: {
                    color: config.outlineColor || color,
                    width: config.outlineWidth || 2
                }
            });
        }
    }

    /**
     * Calculate the approximate bounding box dimensions for a text label
     */
    calculateLabelBounds(text: string, fontSize: number, point: any): {
        minX: number;
        maxX: number;
        minY: number;
        maxY: number;
    } {
        // Estimate character width (approximately 0.6 * fontSize for most fonts)
        const charWidth = fontSize * 0.6;
        // Handle multi-line text
        const lines = text.split('\n');
        const maxLineLength = Math.max(...lines.map(line => line.length));
        const textWidth = maxLineLength * charWidth;
        const textHeight = lines.length * fontSize * 1.2; // 1.2 for line height

        // Add padding
        const padding = fontSize * 0.5;

        return {
            minX: point.x - textWidth / 2 - padding,
            maxX: point.x + textWidth / 2 + padding,
            minY: point.y - textHeight / 2 - padding,
            maxY: point.y + textHeight / 2 + padding
        };
    }

    /**
     * Check if two bounding boxes overlap
     */
    boundsOverlap(bounds1: any, bounds2: any): boolean {
        return !(bounds1.maxX < bounds2.minX ||
            bounds1.minX > bounds2.maxX ||
            bounds1.maxY < bounds2.minY ||
            bounds1.minY > bounds2.maxY);
    }

    /**
     * Find a non-overlapping position for a label
     */
    findNonOverlappingPosition(
        labelPoint: any,
        labelText: string,
        fontSize: number,
        yoffset: number,
        measurementId: string
    ): { point: any; yoffset: number } {
        if (!this.state.printReadyLabels) {
            return { point: labelPoint, yoffset };
        }

        // Get all existing label graphics except the current measurement's labels
        const existingLabels = this.labelLayer.graphics.filter(g =>
            g.attributes &&
            g.attributes.labelType === 'main' &&
            g.attributes.measurementId !== measurementId
        );

        if (existingLabels.length === 0) {
            return { point: labelPoint, yoffset };
        }

        // Calculate bounds for the proposed label position
        const proposedBounds = this.calculateLabelBounds(
            labelText,
            fontSize,
            labelPoint
        );

        // Adjust bounds for yoffset
        proposedBounds.minY += yoffset;
        proposedBounds.maxY += yoffset;

        // Check for overlaps with existing labels
        let hasOverlap = false;
        for (let i = 0; i < existingLabels.length; i++) {
            const existingLabel = existingLabels.getItemAt(i);
            const existingSymbol = existingLabel.symbol;
            const existingPoint = existingLabel.geometry;
            const existingYOffset = existingSymbol.yoffset || 0;
            const existingFontSize = existingSymbol.font?.size || 12;

            const existingBounds = this.calculateLabelBounds(
                existingSymbol.text,
                existingFontSize,
                existingPoint
            );

            // Adjust for existing yoffset
            existingBounds.minY += existingYOffset;
            existingBounds.maxY += existingYOffset;

            if (this.boundsOverlap(proposedBounds, existingBounds)) {
                hasOverlap = true;
                break;
            }
        }

        if (!hasOverlap) {
            return { point: labelPoint, yoffset };
        }

        // Try alternative positions: up, down, left, right, diagonal positions
        const offsetMultiplier = fontSize * 2.5;
        const alternativeOffsets = [
            { xoff: 0, yoff: -offsetMultiplier * 2 },      // Further up
            { xoff: 0, yoff: offsetMultiplier * 2 },       // Further down
            { xoff: offsetMultiplier, yoff: 0 },            // Right
            { xoff: -offsetMultiplier, yoff: 0 },           // Left
            { xoff: offsetMultiplier, yoff: -offsetMultiplier }, // Upper right
            { xoff: -offsetMultiplier, yoff: -offsetMultiplier }, // Upper left
            { xoff: offsetMultiplier, yoff: offsetMultiplier },   // Lower right
            { xoff: -offsetMultiplier, yoff: offsetMultiplier },  // Lower left
            { xoff: 0, yoff: -offsetMultiplier * 3 },      // Much further up
            { xoff: 0, yoff: offsetMultiplier * 3 }        // Much further down
        ];

        for (const altOffset of alternativeOffsets) {
            const altPoint = new this.Point({
                x: labelPoint.x + altOffset.xoff,
                y: labelPoint.y + altOffset.yoff,
                spatialReference: labelPoint.spatialReference
            });

            const altBounds = this.calculateLabelBounds(labelText, fontSize, altPoint);
            altBounds.minY += yoffset;
            altBounds.maxY += yoffset;

            let altHasOverlap = false;
            for (let i = 0; i < existingLabels.length; i++) {
                const existingLabel = existingLabels.getItemAt(i);
                const existingSymbol = existingLabel.symbol;
                const existingPoint = existingLabel.geometry;
                const existingYOffset = existingSymbol.yoffset || 0;
                const existingFontSize = existingSymbol.font?.size || 12;

                const existingBounds = this.calculateLabelBounds(
                    existingSymbol.text,
                    existingFontSize,
                    existingPoint
                );

                existingBounds.minY += existingYOffset;
                existingBounds.maxY += existingYOffset;

                if (this.boundsOverlap(altBounds, existingBounds)) {
                    altHasOverlap = true;
                    break;
                }
            }

            if (!altHasOverlap) {
                return { point: altPoint, yoffset };
            }
        }

        // If no non-overlapping position found, return original position
        return { point: labelPoint, yoffset };
    }

    addMeasurementLabel(geometry: any, measurement: MeasurementRecord) {
        const config = this.props.config || {};
        const autoLabelMeasurements = config.autoLabelMeasurements !== false;

        if (!autoLabelMeasurements) return;

        let labelPoint;
        let labelText;

        if (geometry.type === 'point') {
            labelPoint = geometry;
            labelText = this.getPointLabelText(measurement.coordinates);
        } else if (geometry.type === 'polyline') {
            // For single-segment lines (2 vertices), calculate true geometric midpoint
            const isSimpleLine = geometry.paths[0] && geometry.paths[0].length === 2;

            if (isSimpleLine) {
                // Calculate geometric midpoint between the two vertices
                const start = geometry.paths[0][0];
                const end = geometry.paths[0][1];
                const midX = (start[0] + end[0]) / 2;
                const midY = (start[1] + end[1]) / 2;

                labelPoint = new this.Point({
                    x: midX,
                    y: midY,
                    spatialReference: geometry.spatialReference
                });
            } else {
                // For multi-segment lines, use the middle vertex
                const midIndex = Math.floor(geometry.paths[0].length / 2);
                const midPoint = geometry.paths[0][midIndex];
                labelPoint = new this.Point({
                    x: midPoint[0],
                    y: midPoint[1],
                    spatialReference: geometry.spatialReference
                });
            }

            labelText = this.distanceLabelText(measurement.totalDistance, measurement.linearUnit);
        } else if (measurement.type === 'circle') {
            labelPoint = geometry.centroid;
            labelText = this.circleLabelText(measurement.radius, measurement.perimeter, measurement.totalArea, measurement.linearUnit, measurement.areaUnit);
        } else {
            labelPoint = geometry.centroid;
            labelText = this.areaLabelText(measurement.totalArea, measurement.perimeter, measurement.areaUnit, measurement.linearUnit);
        }

        // Main measurement label - adjust offsets for print-ready mode
        const printMode = this.state.printReadyLabels;
        let yoffset = 0;
        let fontSize = config.labelFontSize || 12;
        let haloSize = config.labelHaloSize ?? 2;

        if (geometry.type === 'point') {
            yoffset = printMode ? -32 : -15;  // More offset for print
            fontSize = config.labelFontSize || (printMode ? 10 : 10);
        } else if (geometry.type === 'polyline') {
            yoffset = printMode ? -8 : 0;  // More offset for print
            fontSize = config.labelFontSize || (printMode ? 11 : 12);
        } else {
            // Polygon/area/circle labels
            yoffset = printMode ? -10 : 0;  // More offset for print
            fontSize = config.labelFontSize || (printMode ? 11 : 12);
        }

        if (printMode) {
            haloSize = (config.labelHaloSize ?? 2) + 0.5;  // Slightly larger halo for print
        }

        // Calculate angle for single-segment polylines
        let labelAngle = 0;
        const isSimpleLine = geometry.type === 'polyline' && geometry.paths[0] && geometry.paths[0].length === 2;

        if (isSimpleLine && this.state.jimuMapView && this.state.jimuMapView.view) {
            const view = this.state.jimuMapView.view;
            const start = geometry.paths[0][0];
            const end = geometry.paths[0][1];

            // Create points in map coordinates
            const startPoint = new this.Point({
                x: start[0],
                y: start[1],
                spatialReference: geometry.spatialReference
            });
            const endPoint = new this.Point({
                x: end[0],
                y: end[1],
                spatialReference: geometry.spatialReference
            });

            // Convert to screen coordinates
            const startScreen = view.toScreen(startPoint);
            const endScreen = view.toScreen(endPoint);

            if (startScreen && endScreen) {
                // Calculate angle in screen space
                const dx = endScreen.x - startScreen.x;
                const dy = endScreen.y - startScreen.y;
                labelAngle = Math.atan2(dy, dx) * (180 / Math.PI);

                // Normalize angle to keep text readable (avoid upside-down text)
                if (labelAngle > 90) {
                    labelAngle -= 180;
                } else if (labelAngle < -90) {
                    labelAngle += 180;
                }
            }
        }

        // Lines: run the label parallel to the line and, with Offset Labels on, clear of it
        let mainVerticalAlignment: 'top' | 'bottom' | undefined;
        const simpleLinePlacement = this.getLineLabelPlacement(geometry);
        if (simpleLinePlacement) {
            labelPoint = simpleLinePlacement.point;
            labelAngle = simpleLinePlacement.angle;
            mainVerticalAlignment = simpleLinePlacement.verticalAlignment;
            if (mainVerticalAlignment) yoffset = 0;  // the offset already clears the line
        }

        const textSymbol = new this.TextSymbol({
            text: labelText,
            color: config.labelColor || 'white',
            haloColor: config.labelHaloColor || measurement.color,
            haloSize: haloSize,
            font: {
                size: fontSize,
                family: config.labelFontFamily || 'Arial',
                weight: config.labelFontWeight || 'bold',
                style: config.labelFontStyle || 'normal'
            },
            angle: labelAngle,  // Apply rotation for single-segment lines
            ...(mainVerticalAlignment ? { verticalAlignment: mainVerticalAlignment } : {}),
            yoffset: yoffset
        });

        const labelGraphic = new this.Graphic({
            geometry: labelPoint,
            symbol: textSymbol,
            attributes: {
                measurementId: measurement.id,
                labelType: 'main'
            }
        });

        this.labelLayer.add(labelGraphic);

        // Add segment labels (skip for point, circle, and if segment labels are disabled)
        if (this.state.showSegmentLabels && geometry.type !== 'point' && measurement.type !== 'circle' && measurement.segments && measurement.segments.length > 0) {
            // Skip segment labels for polylines with only 2 vertices (single segment) - show only total
            const isSimpleLine = geometry.type === 'polyline' && geometry.paths[0] && geometry.paths[0].length === 2;

            if (!isSimpleLine) {
                measurement.segments.forEach((segment, index) => {
                    // Calculate midpoint of the segment
                    const startCoords = geometry.type === 'polyline'
                        ? geometry.paths[0][index]
                        : geometry.rings[0][index];
                    const endCoords = geometry.type === 'polyline'
                        ? geometry.paths[0][index + 1]
                        : geometry.rings[0][index + 1];

                    if (!startCoords || !endCoords) return;

                    const midX = (startCoords[0] + endCoords[0]) / 2;
                    const midY = (startCoords[1] + endCoords[1]) / 2;

                    const segmentLabelPoint = new this.Point({
                        x: midX,
                        y: midY,
                        spatialReference: geometry.spatialReference
                    });

                    const placement = this.getSegmentLabelPlacement(geometry, startCoords, endCoords);

                    // Apply print-ready adjustments to segment labels
                    const segmentFontSize = config.segmentLabelFontSize || (printMode ? 10 : 10);
                    const segmentHaloSize = config.segmentLabelHaloSize ?? config.labelHaloSize ?? (printMode ? 2 : 1.5);

                    const segmentTextSymbol = new this.TextSymbol({
                        text: `${segment.label}: ${this.formatMeasure(segment.distance, measurement.linearUnit)}`,
                        color: config.segmentLabelColor || config.labelColor || 'white',
                        haloColor: config.segmentLabelHaloColor || config.labelHaloColor || measurement.color,
                        haloSize: segmentHaloSize,
                        font: {
                            size: segmentFontSize,
                            family: config.segmentLabelFontFamily || 'Arial',
                            weight: config.segmentLabelFontWeight || 'normal',
                            style: config.segmentLabelFontStyle || 'normal'
                        },
                        angle: placement.angle,  // Apply rotation to align with segment
                        ...(placement.verticalAlignment
                            ? { verticalAlignment: placement.verticalAlignment }
                            : { yoffset: printMode ? -5 : 0 })  // Offset off: keep the old print nudge
                    });

                    const segmentLabelGraphic = new this.Graphic({
                        geometry: placement.point,
                        symbol: segmentTextSymbol,
                        attributes: {
                            measurementId: measurement.id,
                            labelType: 'segment',
                            segmentId: segment.id
                        }
                    });

                    this.labelLayer.add(segmentLabelGraphic);
                });
            }
        }
    }

    /** Decimal places for a value, from the widget's precision settings. */
    getDecimals(value: number): number {
        const config = this.props.config || {};
        const precision = config.decimalPrecision ?? 2;
        const v = Math.abs(value);
        if (config.fixedDecimalPlaces === true) return Math.max(0, Math.min(10, precision));
        if (v < 0.01) return Math.max(precision, 4);
        if (v < 1) return Math.max(precision, 3);
        if (v < 10) return precision;
        if (v < 100) return Math.max(precision - 1, 0);
        return 0;
    }

    /** Number in the app language: 1,234.56 in English, 1 234,56 in French. */
    formatValue(value: number, locale?: string): string {
        const d = this.getDecimals(value);
        try {
            return new Intl.NumberFormat(locale || __locale(), { minimumFractionDigits: d, maximumFractionDigits: d }).format(value);
        } catch (_) {
            return this.formatValueInvariant(value);
        }
    }

    /** Number with "," thousands and "." decimals, whatever the app language. Used for CSV. */
    formatValueInvariant(value: number): string {
        const parts = value.toFixed(this.getDecimals(value)).split('.');
        parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
        return parts.join('.');
    }

    /** Widget unit id to the browser's own unit name (Intl), for units Intl knows. */
    static INTL_UNITS: Record<string, string> = {
        'meters': 'meter', 'kilometers': 'kilometer', 'miles': 'mile', 'feet': 'foot',
        'yards': 'yard', 'inches': 'inch', 'centimeters': 'centimeter',
        'acres': 'acre', 'hectares': 'hectare'
    };

    /** Widget unit id to a translation key, for units Intl does not know. */
    static UNIT_KEYS: Record<string, string> = {
        'square-meters': 'unitSquareMeters', 'squareMeters': 'unitSquareMeters',
        'square-kilometers': 'unitSquareKilometers', 'squareKilometers': 'unitSquareKilometers',
        'square-feet': 'unitSquareFeet', 'squareFeet': 'unitSquareFeet',
        'square-miles': 'unitSquareMiles', 'squareMiles': 'unitSquareMiles',
        'square-yards': 'unitSquareYards', 'squareYards': 'unitSquareYards',
        'nautical-miles': 'unitNauticalMiles', 'nauticalMiles': 'unitNauticalMiles', 'nauticalmiles': 'unitNauticalMiles'
    };

    /**
     * Value and unit in the app language, split so the unit can be styled on its own.
     * Linear units, acres and hectares come from the browser (Intl), so they are right
     * in every language with no translation work; square units come from the
     * translation file; custom units use the label the app author gave them.
     */
    measureParts(value: number, unit: string, locale?: string): { num: string; unit: string } {
        const v = Number(value) || 0;
        const num = this.formatValue(v, locale);
        const custom = this.getCustomLinearUnits().find(u => u.name === unit) || this.getCustomAreaUnits().find(u => u.name === unit);
        if (custom) return { num, unit: custom.label || unit };
        const intlUnit = EnhancedMeasurement.INTL_UNITS[unit];
        if (intlUnit) {
            try {
                const d = this.getDecimals(v);
                const parts = new Intl.NumberFormat(locale || __locale(), {
                    style: 'unit', unit: intlUnit, unitDisplay: 'long',
                    minimumFractionDigits: d, maximumFractionDigits: d
                } as any).formatToParts(v);
                const unitText = parts.filter((p: any) => p.type === 'unit').map((p: any) => p.value).join('').trim();
                if (unitText) return { num, unit: unitText };
            } catch (_) { /* older browser: fall through */ }
        }
        const key = EnhancedMeasurement.UNIT_KEYS[unit];
        if (key) return { num, unit: locale === 'en' ? ((__enMessages as any)[key] || unit) : __t(key) };
        return { num, unit };
    }

    /** "108 mètres", "1 234,5 mètres carrés", "2.5 miles": value and unit in the app language. */
    formatMeasure(value: number, unit: string, locale?: string): string {
        const p = this.measureParts(value, unit, locale);
        return `${p.num} ${p.unit}`;
    }

    /** Unit name on its own in the app language ("mètres"), for headers. */
    getUnitName(unit: string): string {
        return this.measureParts(2, unit).unit;
    }

    /** formatMeasure for the PDF: English when the app language is outside Latin-1. */
    pdfMeasure(value: number, unit: string): string {
        const t = this.formatMeasure(value, unit);
        return /[^\u0000-\u00ff]/.test(t.replace(/[\u00a0\u202f]/g, ' ')) ? this.formatMeasure(value, unit, 'en') : t.replace(/[\u202f]/g, ' ');
    }

    /**
     * Returns an inline SVG path icon for a given measurement type.
     * Used to give each measurement card a visual cue independent of color.
     */
    getTypeIconPath(type: string): string {
        switch (type) {
            case 'point':
                return 'M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z M15 11a3 3 0 11-6 0 3 3 0 016 0z';
            case 'distance':
                return 'M13 7h8m0 0v8m0-8l-8 8-4-4-6 6';
            case 'area':
                return 'M4 5a1 1 0 011-1h4a1 1 0 011 1v7a1 1 0 001 1h4a1 1 0 001-1V5a1 1 0 011-1h4a1 1 0 011 1v14a1 1 0 01-1 1H5a1 1 0 01-1-1V5z';
            case 'circle':
                return 'M12 21a9 9 0 100-18 9 9 0 000 18z';
            case 'triangle':
                return 'M12 4L3 20h18L12 4z';
            default:
                return 'M4 6h16M4 12h16M4 18h16';
        }
    }

    /**
     * Returns a short human label for the currently-active tool.
     */
    getToolLabel(tool: string | null): string {
        const config = this.props.config || {};
        switch (tool) {
            case 'point': return config.pointButtonText || 'Point';
            case 'distance': return __tc(config.lineButtonText, "line");
            case 'freehand-polyline': return __tc(config.freehandLineButtonText, "freehandLine");
            case 'rectangle': return __tc(config.rectangleButtonText, "rectangle");
            case 'area': return __tc(config.areaButtonText, "area");
            case 'freehand-polygon': return __tc(config.freehandAreaButtonText, "freehandArea");
            case 'circle': return __tc(config.circleButtonText, "circle");
            case 'triangle': return __tc(config.triangleButtonText, "triangle");
            case 'edit': return __t("editVertices2");
            default: return '';
        }
    }

    /**
     * Returns interaction hint text for the active tool (shown in draw-mode banner).
     */
    getToolHint(tool: string | null): string {
        switch (tool) {
            case 'point':
                return __t("clickOnTheMapToPlace");
            case 'distance':
                return __t("clickToAddPointsDoubleClick");
            case 'area':
                return __t("clickToAddVerticesDoubleClick");
            case 'freehand-polyline':
            case 'freehand-polygon':
                return __t("clickAndDragOnTheMap");
            case 'rectangle':
                return __t("clickAndDragToDrawA");
            case 'circle':
                return __t("clickCenterDragForRadiusEsc");
            case 'triangle':
                return __t("click3PointsHoldShiftFor");
            case 'edit':
                return __t("dragVerticesToReshapeEscWhen");
            default:
                return '';
        }
    }

    /** Format a date as relative ("3 min ago", "Yesterday") for the past 24h, then absolute. */
    formatRelativeDate(date: Date): string {
        if (!date) return '';
        const d = date instanceof Date ? date : new Date(date);
        const now = Date.now();
        const diffMs = now - d.getTime();
        const diffSec = Math.round(diffMs / 1000);
        if (diffSec < 5) return 'just now';
        if (diffSec < 60) return `${diffSec} sec ago`;
        const diffMin = Math.round(diffSec / 60);
        if (diffMin < 60) return `${diffMin} min ago`;
        const diffHr = Math.round(diffMin / 60);
        if (diffHr < 24) return `${diffHr} hr ago`;
        const startOfToday = new Date(); startOfToday.setHours(0, 0, 0, 0);
        const startOfDate = new Date(d); startOfDate.setHours(0, 0, 0, 0);
        const dayDiff = Math.round((startOfToday.getTime() - startOfDate.getTime()) / 86400000);
        if (dayDiff === 1) return `Yesterday, ${d.toLocaleTimeString(__locale(), { hour: 'numeric', minute: '2-digit' })}`;
        if (dayDiff < 7) return d.toLocaleDateString(__locale(), { weekday: 'short' }) + ', ' + d.toLocaleTimeString(__locale(), { hour: 'numeric', minute: '2-digit' });
        return d.toLocaleDateString(__locale()) + ' ' + d.toLocaleTimeString(__locale(), { hour: 'numeric', minute: '2-digit' });
    }

    activateTool(tool: 'point' | 'distance' | 'freehand-polyline' | 'rectangle' | 'area' | 'freehand-polygon' | 'circle' | 'triangle' | 'edit') {
        this.beacon?.action('measure');
        if (!this.state.sketchWidget) return;

        if (this.state.currentTool === tool) {
            if (tool === 'edit') {
                this.stopEditingVertices();
                return;
            }
            this.setState({ currentTool: null, liveMeasurement: null, editingMeasurementId: null });
            this.state.sketchWidget.cancel();
            this.clearLiveLabel();
            if (typeof this.cleanupTriangleHandlers === 'function') {
                this.cleanupTriangleHandlers();
            }
            return;
        }

        // Cancel any existing sketch operation
        this.editMenuTargetId = null;
        this.state.sketchWidget.cancel();
        this.clearLiveLabel();
        if (typeof this.cleanupTriangleHandlers === 'function') {
            this.cleanupTriangleHandlers();
        }

        // Check if autoClearOnToolSwitch is enabled
        const config = this.props.config || {};
        const autoClearOnToolSwitch = config.autoClearOnToolSwitch === true;

        // If switching tools and autoClearOnToolSwitch is enabled, clear all measurements
        if (this.state.currentTool && autoClearOnToolSwitch) {
            this.sketchLayer.removeAll();
            this.labelLayer.removeAll();
            this.measurementCount = 0;
            this.setState({
                measurements: [],
                expandedMeasurements: new Set()
            });
        }

        // Handle edit tool specially
        if (tool === 'edit') {
            this.setState({
                currentTool: tool,
                liveMeasurement: null,
                editingMeasurementId: null
            });
            // Edit mode: user can click on existing graphics to edit their vertices
            // The sketch widget's update events will handle the editing
            return;
        }

        // Auto-disable segment labels for freehand tools
        if ((tool === 'freehand-polyline' || tool === 'freehand-polygon') && this.state.showSegmentLabels) {
            this.setState({
                currentTool: tool,
                liveMeasurement: null,
                editingMeasurementId: null,
                showSegmentLabels: false
            }, () => {
                // Remove existing segment labels
                const segmentLabels = this.labelLayer.graphics.filter(g =>
                    g.attributes && g.attributes.labelType === 'segment'
                );
                segmentLabels.forEach(label => this.labelLayer.remove(label));
            });
        } else {
            this.setState({ currentTool: tool, liveMeasurement: null, editingMeasurementId: null });
        }

        if (tool === 'point') {
            this.state.sketchWidget.create('point');
        } else if (tool === 'distance') {
            this.state.sketchWidget.create('polyline');
        } else if (tool === 'freehand-polyline') {
            this.state.sketchWidget.create('polyline', { mode: 'freehand' });
        } else if (tool === 'rectangle') {
            this.state.sketchWidget.create('rectangle');
        } else if (tool === 'area') {
            this.state.sketchWidget.create('polygon');
        } else if (tool === 'freehand-polygon') {
            this.state.sketchWidget.create('polygon', { mode: 'freehand' });
        } else if (tool === 'circle') {
            this.state.sketchWidget.create('circle');
        } else if (tool === 'triangle') {
            this.setupTriangleDrawing();
        }
    }

    /**
     * Ends vertex editing and keeps the changes. Used by Stop editing in the measurement menu,
     * the Done button in the banner, and the Esc key.
     */
    stopEditingVertices() {
        this.editMenuTargetId = null;
        const sketch = this.state.sketchWidget;
        if (sketch) {
            try {
                // complete() keeps the edit and fires the normal update-complete event, which recalculates the measurement
                if (sketch.state === 'active' && typeof sketch.complete === 'function') sketch.complete();
                else sketch.cancel();
            } catch (_) {
                try { sketch.cancel(); } catch (__) { /* nothing left to stop */ }
            }
        }
        this.clearLiveLabel();
        this.setState({ currentTool: null, liveMeasurement: null, editingMeasurementId: null });
    }

    editMeasurementVertices(measurementId: string) {
        // The same menu item reads "Stop editing" while this measurement is being edited
        if (this.state.editingMeasurementId === measurementId) {
            this.stopEditingVertices();
            return;
        }

        const measurement = this.state.measurements.find(m => m.id === measurementId);
        if (!measurement || !measurement.graphic || !this.state.sketchWidget) return;

        // Only allow editing lines and polygons (not points or circles)
        const geometryType = measurement.geometry?.type;
        if (geometryType !== 'polyline' && geometryType !== 'polygon') {
            console.warn('Vertex editing is only available for lines and polygons');
            return;
        }

        // For circles, don't allow vertex editing (they need special handling)
        if (measurement.type === 'circle') {
            console.warn('Vertex editing is not available for circles');
            return;
        }

        // Finish an edit already in progress (keeping its changes), or cancel a drawing in progress
        const activeSketch = this.state.sketchWidget;
        try {
            if (this.state.currentTool === 'edit' && activeSketch.state === 'active' && typeof activeSketch.complete === 'function') activeSketch.complete();
            else activeSketch.cancel();
        } catch (_) {
            try { activeSketch.cancel(); } catch (__) { /* nothing to stop */ }
        }
        this.clearLiveLabel();
        if (typeof this.cleanupTriangleHandlers === 'function') {
            this.cleanupTriangleHandlers();
        }

        // Set to edit mode
        this.editMenuTargetId = measurementId;
        this.setState({
            currentTool: 'edit',
            liveMeasurement: null,
            editingMeasurementId: measurementId
        });

        // Start the update/reshape operation on the graphic
        this.state.sketchWidget.update([measurement.graphic], {
            tool: 'reshape',
            enableRotation: false,
            enableScaling: false,
            reshapeOptions: {
                edgeOperation: 'split',
                shapeOperation: 'move',
                vertexOperation: 'move'
            }
        });
    }

    deleteMeasurement(id: string, opts: { showToast?: boolean } = { showToast: true }) {
        const measurement = this.state.measurements.find(m => m.id === id);
        if (!measurement) return;
        if (this.nearMeLinkedId === id) this.nearMeLinkedId = null;
        if (this.editMenuTargetId === id) this.editMenuTargetId = null;

        const action: HistoryAction = { type: 'DELETE', measurement: measurement };

        // Record this action in undo history BEFORE deleting
        this.recordAction(action);

        // Remove the graphic
        this.sketchLayer.remove(measurement.graphic);

        // Remove all labels associated with this measurement
        const labelsToRemove = this.labelLayer.graphics.filter(g => {
            return g.attributes && g.attributes.measurementId === id;
        });

        labelsToRemove.forEach(label => this.labelLayer.remove(label));

        // Drop ref-map entries — keeps the Maps from growing unbounded
        this.exportTriggerRefs.delete(id);
        this.overflowTriggerRefs.delete(id);
        this._statsCache = null;

        this.setState(prevState => ({
            measurements: prevState.measurements.filter(m => m.id !== id),
            expandedMeasurements: new Set(
                Array.from(prevState.expandedMeasurements).filter(expId => expId !== id)
            ),
            // If we're currently viewing this measurement in the detail pane, fall back to the list
            detailViewMeasurementId: prevState.detailViewMeasurementId === id ? null : prevState.detailViewMeasurementId,
            undoToast: opts.showToast !== false
                ? { message: __t('deletedLabel', { label: String(measurement.label) }), action }
                : prevState.undoToast
        }));

        if (opts.showToast !== false) {
            if (this.deleteToastTimer) clearTimeout(this.deleteToastTimer);
            this.deleteToastTimer = setTimeout(() => {
                this.safeSetState({ undoToast: null });
                this.deleteToastTimer = null;
            }, 6000);
        }
    }

    /** Inline-rename a measurement label (used by the editable card title). */
    renameMeasurement(id: string, newLabel: string) {
        const trimmed = (newLabel || '').trim();
        if (!trimmed) return; // ignore empty rename — keep existing label
        this.setState(prevState => ({
            measurements: prevState.measurements.map(m => m.id === id ? { ...m, label: trimmed } : m),
            renamingMeasurementId: null,
            renamingValue: ''
        }), () => {
            // Update map labels with the new name
            const updated = this.state.measurements.find(m => m.id === id);
            if (updated) {
                this.refreshSingleMeasurementLabels(updated);
            }
        });
        this._statsCache = null;
    }

    /** Update a measurement's color (palette swatch in the card header). */
    setMeasurementColor(id: string, newColor: string) {
        const measurement = this.state.measurements.find(m => m.id === id);
        if (!measurement) return;
        // Recolor the on-map graphic symbol
        try {
            const newSymbol = this.createSymbol(measurement.geometry?.type || measurement.type, newColor);
            if (measurement.graphic && newSymbol) {
                measurement.graphic.symbol = newSymbol;
            }
            // Recolor associated labels
            this.labelLayer.graphics.forEach((g: any) => {
                if (g.attributes && g.attributes.measurementId === id && g.symbol && g.symbol.color !== undefined) {
                    const sym = g.symbol.clone ? g.symbol.clone() : g.symbol;
                    sym.color = newColor;
                    g.symbol = sym;
                }
            });
        } catch (_) { /* symbol creation can fail for unusual geometries; ignore */ }

        this.setState(prevState => ({
            measurements: prevState.measurements.map(m => m.id === id ? { ...m, color: newColor } : m),
            colorPickerForId: null
        }));
    }

    /** Duplicate a measurement (creates a new measurement record with a cloned graphic and a fresh color). */
    duplicateMeasurement(id: string) {
        const original = this.state.measurements.find(m => m.id === id);
        if (!original || !original.graphic) return;
        try {
            const clonedGraphic = original.graphic.clone();
            // Slight offset so the duplicate is visible
            const geom = clonedGraphic.geometry;
            if (geom && geom.spatialReference) {
                const offset = 100; // map units; visible at most zoom levels
                if (geom.type === 'point') {
                    clonedGraphic.geometry = geom.clone();
                    clonedGraphic.geometry.x = (geom as any).x + offset;
                    clonedGraphic.geometry.y = (geom as any).y + offset;
                } else if ((geom as any).paths) {
                    const cloned = geom.clone();
                    (cloned as any).paths = (geom as any).paths.map((path: any[]) => path.map((pt: any[]) => [pt[0] + offset, pt[1] + offset]));
                    clonedGraphic.geometry = cloned;
                } else if ((geom as any).rings) {
                    const cloned = geom.clone();
                    (cloned as any).rings = (geom as any).rings.map((ring: any[]) => ring.map((pt: any[]) => [pt[0] + offset, pt[1] + offset]));
                    clonedGraphic.geometry = cloned;
                }
            }
            // Pick a fresh color (one not currently in use, if available)
            const usedColors = new Set(this.state.measurements.map(m => m.color));
            const newColor = (this.colorPalette || []).find(c => !usedColors.has(c)) || this.colorPalette[this.state.measurements.length % this.colorPalette.length];
            const newSymbol = this.createSymbol(clonedGraphic.geometry?.type || original.type, newColor);
            if (newSymbol) clonedGraphic.symbol = newSymbol;
            this.sketchLayer.add(clonedGraphic);
            // createMeasurement assigns a fresh id, labels, and pushes into state
            this.createMeasurement(clonedGraphic);
        } catch (e) {
            console.warn('Duplicate failed:', e);
        }
    }

    /** Undo the most recent delete (called from the undo-toast button). */
    undoLastDelete() {
        const toast = this.state.undoToast;
        if (!toast) return;
        // Bulk delete: each deletion pushed its own DELETE action, so undo() once per item.
        if (toast.bulkCount && toast.bulkCount > 0) {
            for (let i = 0; i < toast.bulkCount; i++) this.undo();
            if (this.deleteToastTimer) { clearTimeout(this.deleteToastTimer); this.deleteToastTimer = null; }
            this.setState({ undoToast: null });
            return;
        }
        if (!toast.action || (toast.action.type !== 'DELETE' && toast.action.type !== 'MODIFY')) return;
        // The unified undo() handler already knows how to revert DELETE and MODIFY actions,
        // but since we've already pushed it to the undo stack via recordAction,
        // just call undo() — it'll pop our action and restore.
        this.undo();
        if (this.deleteToastTimer) { clearTimeout(this.deleteToastTimer); this.deleteToastTimer = null; }
        this.setState({ undoToast: null });
    }

    clearAllMeasurements() {
        this.setState({ showClearAllDialog: true });
    }

    confirmClearAll() {
        // Clear sketch layer
        this.sketchLayer.removeAll();

        // Clear label layer
        this.labelLayer.removeAll();

        // Cancel any active sketch operation
        if (this.state.sketchWidget) {
            this.state.sketchWidget.cancel();
        }

        // Reset measurement count
        this.measurementCount = 0;

        this.setState({
            measurements: [],
            expandedMeasurements: new Set(),
            detailViewMeasurementId: null,
            currentTool: null,
            liveMeasurement: null,
            showClearAllDialog: false,
            undoStack: [],  // Clear undo history
            redoStack: []   // Clear redo history
        });
    }

    togglePrintReadyLabels() {
        const newPrintReadyState = !this.state.printReadyLabels;

        this.setState({ printReadyLabels: newPrintReadyState }, () => {
            // Refresh all labels with new offsets
            this.refreshAllLabels();
        });
    }

    refreshAllLabels() {
        // Remove all existing labels
        this.labelLayer.removeAll();

        // Recreate labels for all measurements with updated offsets
        this.state.measurements.forEach(measurement => {
            if (measurement.geometry) {
                this.addMeasurementLabel(measurement.geometry, measurement);
            }
        });
    }

    setupTriangleDrawing() {
        if (!this.state.jimuMapView || !this.state.jimuMapView.view) return;

        const view = this.state.jimuMapView.view;

        // Reset triangle state and clear live measurements
        this.setState({ trianglePoints: [], liveMeasurement: null });
        this.clearLiveLabel();

        // Stop popups from opening while the triangle tool takes map clicks.
        this.suspendMapPopups(view);

        let startPoint: any = null;
        let previewGraphic: any = null;

        const clickHandler = view.on('click', (event: any) => {
            event.stopPropagation();

            if (!startPoint) {
                // First click - set start point
                startPoint = event.mapPoint;
            } else {
                // Second click - complete triangle
                const endPoint = event.mapPoint;

                // Clear live measurement and label
                this.setState({ liveMeasurement: null });
                this.clearLiveLabel();

                // Remove preview
                if (previewGraphic) {
                    this.sketchLayer.remove(previewGraphic);
                    previewGraphic = null;
                }

                // Calculate final equilateral triangle
                const triangle = this.calculateEquilateralTriangle(startPoint, endPoint);

                // Create final graphic
                const color = this.colorPalette[this.measurementCount % this.colorPalette.length];
                const graphic = new this.Graphic({
                    geometry: triangle,
                    symbol: this.createSymbol('polygon', color),
                    attributes: {
                        measurementId: `triangle-${Date.now()}`
                    }
                });

                this.sketchLayer.add(graphic);
                this.createMeasurement(graphic);

                // Reset
                startPoint = null;

                // Cleanup handlers
                clickHandler.remove();
                pointerMoveHandler.remove();
                this.resumeMapPopups();
                view.container.style.cursor = 'default';

                // Restart if continuous drawing
                const continuousDrawing = this.props.config?.continuousDrawing !== false;
                if (continuousDrawing && this.state.currentTool === 'triangle') {
                    setTimeout(() => {
                        if (this.state.currentTool === 'triangle') {
                            this.setupTriangleDrawing();
                        }
                    }, 100);
                } else {
                    this.setState({ currentTool: null });
                }
            }
        });

        const pointerMoveHandler = view.on('pointer-move', (event: any) => {
            if (!startPoint) return;

            const currentPoint = view.toMap({ x: event.x, y: event.y });
            if (!currentPoint) return;

            // Remove previous preview
            if (previewGraphic) {
                this.sketchLayer.remove(previewGraphic);
            }

            // Calculate equilateral triangle
            const triangle = this.calculateEquilateralTriangle(startPoint, currentPoint);

            // Create preview graphic
            const color = this.colorPalette[this.measurementCount % this.colorPalette.length];
            previewGraphic = new this.Graphic({
                geometry: triangle,
                symbol: this.createSymbol('polygon', color)
            });

            this.sketchLayer.add(previewGraphic);

            // Calculate and display live measurements
            try {
                const rings = triangle.rings[0];

                // Geodesic area/perimeter directly on raw JSAPI geometry
                const areaConverted = this.measureArea(triangle, this.state.currentAreaUnit);
                const perimeter = this.measureLength(triangle, this.state.currentLinearUnit);

                // Geodesic side lengths
                const side1 = this.measurePointDistance(rings[0][0], rings[0][1], rings[1][0], rings[1][1], triangle.spatialReference, this.state.currentLinearUnit);
                const side2 = this.measurePointDistance(rings[1][0], rings[1][1], rings[2][0], rings[2][1], triangle.spatialReference, this.state.currentLinearUnit);
                const side3 = this.measurePointDistance(rings[2][0], rings[2][1], rings[0][0], rings[0][1], triangle.spatialReference, this.state.currentLinearUnit);
                const avgSideLength = (side1 + side2 + side3) / 3;

                this.setState({
                    liveMeasurement: {
                        value: this.triangleLabelText(avgSideLength, perimeter, areaConverted, this.state.currentLinearUnit, this.state.currentAreaUnit),
                        type: 'triangle'
                    }
                });

                // Update live label
                this.updateLiveLabel(
                    triangle,
                    this.triangleLabelText(avgSideLength, perimeter, areaConverted, this.state.currentLinearUnit, this.state.currentAreaUnit),
                    'polygon'
                );
            } catch (error) {
                // Ignore errors during live measurement
            }
        });

        // Store handlers for cleanup
        this.triangleClickHandler = {
            remove: () => {
                clickHandler.remove();
                pointerMoveHandler.remove();
                if (previewGraphic) {
                    this.sketchLayer.remove(previewGraphic);
                }
            }
        };

        view.container.style.cursor = 'crosshair';
    }

    calculateEquilateralTriangle(centerPoint: any, edgePoint: any): any {
        // Calculate radius (distance from center to edge)
        const dx = edgePoint.x - centerPoint.x;
        const dy = edgePoint.y - centerPoint.y;
        const radius = Math.sqrt(dx * dx + dy * dy);

        // Calculate three vertices of equilateral triangle
        // First vertex points upward (north)
        const angles = [
            -Math.PI / 2,           // Top vertex (90 degrees up)
            -Math.PI / 2 + (2 * Math.PI / 3),  // Bottom-right vertex (210 degrees)
            -Math.PI / 2 + (4 * Math.PI / 3)   // Bottom-left vertex (330 degrees)
        ];

        const vertices = angles.map(angle => [
            centerPoint.x + radius * Math.cos(angle),
            centerPoint.y + radius * Math.sin(angle)
        ]);

        // Close the polygon
        vertices.push(vertices[0]);

        return new this.Polygon({
            rings: [vertices],
            spatialReference: centerPoint.spatialReference
        });
    }

    /**
     * Stop map popups from opening while a drawing tool takes clicks, and remember the
     * app's own setting so it comes back exactly as it was. Maps SDK 5.2 deprecates
     * view.popup (and view.popupEnabled) in favor of the map component, so the map
     * component's popupDisabled is used when the view sits in an arcgis-map element.
     * Otherwise view.popupEnabled, which works before any popup has been created,
     * unlike view.popup.autoOpenEnabled.
     */
    suspendMapPopups(view: any): void {
        if (!view || this.popupRestore) return;
        try { if (typeof view.closePopup === 'function') view.closePopup(); } catch (_) { /* no popup open */ }
        try {
            const container: any = view.container;
            const mapEl: any = container && typeof container.closest === 'function' ? container.closest('arcgis-map') : null;
            if (mapEl && 'popupDisabled' in mapEl) {
                const prev = mapEl.popupDisabled;
                mapEl.popupDisabled = true;
                this.popupRestore = () => { mapEl.popupDisabled = prev; };
                return;
            }
            if ('popupEnabled' in view) {
                const prev = view.popupEnabled;
                view.popupEnabled = false;
                this.popupRestore = () => { view.popupEnabled = prev; };
                return;
            }
            const popup: any = view.popup;
            if (popup && 'autoOpenEnabled' in popup) {
                const prev = popup.autoOpenEnabled;
                popup.autoOpenEnabled = false;
                this.popupRestore = () => { popup.autoOpenEnabled = prev; };
            }
        } catch (_) { /* popup settings not available on this view */ }
    }

    /** Put map popups back the way suspendMapPopups found them. */
    resumeMapPopups(): void {
        const restore = this.popupRestore;
        this.popupRestore = null;
        if (restore) { try { restore(); } catch (_) { /* view already destroyed */ } }
    }

    cleanupTriangleHandlers() {
        if (this.triangleClickHandler) {
            this.triangleClickHandler.remove();
            this.triangleClickHandler = null;
        }

        // Clear live measurements and labels
        this.clearLiveLabel();
        if (this.state) {
            this.setState({ liveMeasurement: null });
        }

        // Popups back to how the app had them
        this.resumeMapPopups();

        if (this.state && this.state.jimuMapView && this.state.jimuMapView.view && this.state.jimuMapView.view.container) {
            this.state.jimuMapView.view.container.style.cursor = 'default';
        }

        if (this.state) {
            this.setState({ trianglePoints: [] });
        }
    }

    toggleMeasurementExpansion(id: string) {
        this.setState(prevState => {
            const newExpanded = new Set(prevState.expandedMeasurements);
            if (newExpanded.has(id)) {
                newExpanded.delete(id);
            } else {
                newExpanded.add(id);
            }
            return { expandedMeasurements: newExpanded };
        });
    }

    // ==================== Multi-select mode ====================

    /** Toggle select mode on/off. Entering clears any prior selection. */
    toggleSelectMode() {
        this.setState(prev => ({
            selectMode: !prev.selectMode,
            selectedIds: new Set<string>(),
            // Close transient UI so checkboxes render cleanly
            colorPickerForId: null,
            renamingMeasurementId: null,
            exportDropdownOpen: {},
            overflowDropdownOpen: {}
        }));
    }

    /** Toggle one measurement's checkbox. */
    toggleSelected(id: string) {
        this.setState(prev => {
            const next = new Set(prev.selectedIds);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return { selectedIds: next };
        });
    }

    /** Select every currently visible (filtered) measurement, or clear if all are selected. */
    toggleSelectAll(visibleIds: string[]) {
        this.setState(prev => {
            const allSelected = visibleIds.length > 0 && visibleIds.every(id => prev.selectedIds.has(id));
            return { selectedIds: allSelected ? new Set<string>() : new Set(visibleIds) };
        });
    }

    /** Delete every selected measurement. Each delete goes through the normal path
     *  so undo history stays intact; the per-delete toasts are suppressed in favor
     *  of one summary toast. */
    deleteSelected() {
        const ids: string[] = Array.from(this.state.selectedIds);
        if (ids.length === 0) return;
        ids.forEach(id => this.deleteMeasurement(id, { showToast: false }));
        this.setState({
            selectMode: false,
            selectedIds: new Set<string>(),
            undoToast: {
                message: ids.length === 1 ? __t('deletedOneMeasurement') : __t('deletedCountMeasurements', { count: ids.length }),
                action: null,
                bulkCount: ids.length
            }
        });
        if (this.deleteToastTimer) clearTimeout(this.deleteToastTimer);
        this.deleteToastTimer = setTimeout(() => {
            this.deleteToastTimer = null;
            this.safeSetState({ undoToast: null });
        }, 6000);
    }

    /** Export the selected measurements as one GeoJSON file. */
    exportSelectedToGeoJSON() {
        const selected = this.state.measurements.filter(m => this.state.selectedIds.has(m.id));
        if (selected.length === 0) return;
        const config = this.props.config || {};
        const includeTimestamp = config.includeTimestampInExport !== false;
        const geoJSON = this.buildGeoJSONFeatureCollection(selected);
        const dataStr = JSON.stringify(geoJSON, null, 2);
        const dataUri = 'data:application/geo+json;charset=utf-8,' + encodeURIComponent(dataStr);
        const timestamp = includeTimestamp ? `_${new Date().toISOString().split('T')[0]}` : '';
        const linkElement = document.createElement('a');
        linkElement.setAttribute('href', dataUri);
        linkElement.setAttribute('download', `measurements_selected${timestamp}.geojson`);
        linkElement.click();
        this.setState({ selectMode: false, selectedIds: new Set<string>() });
    }

    // ==================== Sorting ====================

    /** Sort a measurements array per the current sortOrder. Non-mutating. */
    sortMeasurements(list: MeasurementRecord[]): MeasurementRecord[] {
        const order = this.state.sortOrder;
        const sorted = [...list];
        switch (order) {
            case 'oldest':
                sorted.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
                break;
            case 'name':
                sorted.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
                break;
            case 'type':
                sorted.sort((a, b) => a.type.localeCompare(b.type) || a.timestamp.getTime() - b.timestamp.getTime());
                break;
            case 'newest':
            default:
                sorted.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
                break;
        }
        return sorted;
    }

    // ==================== Clipboard ====================

    /** Copy text to the clipboard and flash a "Copied" indicator keyed to the stat. */
    copyStatToClipboard(key: string, text: string) {
        const flash = () => {
            this.setState({ copiedStatKey: key });
            if (this.copiedFlashTimer) clearTimeout(this.copiedFlashTimer);
            this.copiedFlashTimer = setTimeout(() => {
                this.copiedFlashTimer = null;
                this.safeSetState({ copiedStatKey: null });
            }, 1500);
        };
        if (navigator?.clipboard?.writeText) {
            navigator.clipboard.writeText(text).then(flash).catch(() => { /* clipboard denied; no flash */ });
        } else {
            // Legacy fallback
            try {
                const ta = document.createElement('textarea');
                ta.value = text;
                ta.style.position = 'fixed';
                ta.style.opacity = '0';
                document.body.appendChild(ta);
                ta.select();
                document.execCommand('copy');
                document.body.removeChild(ta);
                flash();
            } catch (err) { /* give up quietly */ }
        }
    }

    /** Open the full-pane detail view for one measurement; captures list scroll position so we can restore it on exit. */
    // ==================== Terrain (off unless turned on in settings) ====================

    /** Terrain figures are offered only when the builder turned the setting on. */
    terrainOn(): boolean {
        return terrainEnabled(this.terrainConfig());
    }

    /** The three flat config keys (enableTerrain, terrainElevationUrl, terrainGradeLimitPercent) as one object. */
    terrainConfig(): { enabled?: boolean; elevationUrl?: string; gradeLimitPercent?: number } {
        const config = this.props.config || {};
        return { enabled: config.enableTerrain, elevationUrl: config.terrainElevationUrl, gradeLimitPercent: config.terrainGradeLimitPercent };
    }

    /** The figures for a measurement, or null when there are none or its shape changed since. */
    terrainFor(m: MeasurementRecord): { status: 'loading' | 'error' | 'done'; stats?: TerrainStats; profile?: ProfilePoint[]; grades?: number[] } | null {
        const entry = this.state.terrain[m.id];
        if (!entry) return null;
        return entry.sig === pathSignature(pathOf(m)) ? entry : null;
    }

    /**
     * Ask the elevation service for heights along the measurement and work out the
     * terrain figures. A new request cancels the one before it, closing the widget
     * cancels whatever is running, and a cancelled request is not shown as an error.
     */
    async loadTerrain(m: MeasurementRecord): Promise<void> {
        if (!this.terrainOn()) return;
        const path = pathOf(m);
        if (path.length === 0) return;
        const sig = pathSignature(path);
        if (this.terrainAbort) this.terrainAbort.abort();
        const controller = new AbortController();
        this.terrainAbort = controller;
        this.beacon?.action('terrain');
        this.setState(prev => ({ terrain: { ...prev.terrain, [m.id]: { status: 'loading', sig } } }));
        try {
            const [ElevationLayer, Multipoint] = await loadArcGISJSAPIModules(['esri/layers/ElevationLayer', 'esri/geometry/Multipoint']);
            const url = elevationUrl(this.terrainConfig());
            if (!this.terrainLayer || this.terrainLayer.url !== url) {
                this.terrainLayer = { url, layer: new ElevationLayer({ url }) };
            }
            const positions = samplePositions(path);
            const multipoint = new Multipoint({
                points: positions.map(p => [p.lon, p.lat]),
                spatialReference: { wkid: 4326 }
            });
            const result = await this.terrainLayer.layer.queryElevation(multipoint, {
                demResolution: 'finest-contiguous',
                noDataValue: NaN,
                signal: controller.signal
            });
            if (controller.signal.aborted || !this._isMounted) return;
            const heights: any[] = result?.geometry?.points || [];
            const stats = terrainStats(
                positions.map((p, i) => ({ distance: p.distance, elevation: heights[i] ? heights[i][2] : NaN })),
                gradeLimit(this.terrainConfig())
            );
            const profile = buildProfile(positions, positions.map((_p, i) => (heights[i] ? heights[i][2] : NaN)));
            const grades = profileGrades(profile);
            this.setState(prev => ({
                terrain: { ...prev.terrain, [m.id]: stats ? { status: 'done', sig, stats, profile, grades } : { status: 'error', sig } }
            }));
        } catch (err: any) {
            if (controller.signal.aborted || err?.name === 'AbortError') return;
            this.beacon?.error(err, 'terrain');
            if (this._isMounted) this.setState(prev => ({ terrain: { ...prev.terrain, [m.id]: { status: 'error', sig } } }));
        } finally {
            if (this.terrainAbort === controller) this.terrainAbort = null;
        }
    }

    /** Meters shown in the measurement's own length unit. */
    terrainLength(meters: number, m: MeasurementRecord): string {
        return this.formatMeasure(this.convertLinearValue(meters, 'meters', m.linearUnit), m.linearUnit);
    }

    /** Ground length: the measurement's own length scaled by the terrain ratio, so it never reads shorter. */
    terrainGround(stats: any, m: MeasurementRecord): string {
        const measured = m.type === 'distance' ? m.totalDistance : m.perimeter;
        if (typeof measured === 'number' && isFinite(measured) && measured > 0) {
            return this.formatMeasure(measured * groundRatio(stats), m.linearUnit);
        }
        return this.terrainLength(stats.groundLength, m);
    }

    terrainPercent(value: number): string {
        try {
            return new Intl.NumberFormat(__locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value) + '%';
        } catch (_) { return value.toFixed(1) + '%'; }
    }

    /** Elevation in feet or meters, whatever unit the measurement's length is in. */
    terrainElevationText(meters: number, m: MeasurementRecord): string {
        const unit = elevationUnit(m.linearUnit);
        return this.formatMeasure(this.convertLinearValue(meters, 'meters', unit), unit);
    }

    /** A slope in words: "22.4% downhill", "3.0% uphill" or "Level". */
    terrainSlopeText(percent: number): string {
        if (Math.abs(percent) < 0.05) return this.t('terrainSlopeLevel');
        const value = this.terrainPercent(Math.abs(percent));
        return percent < 0 ? this.t('terrainSlopeDown', { value }) : this.t('terrainSlopeUp', { value });
    }

    /**
     * The steepest slope, worded for a regular user. Up to 100% (45 degrees) it reads
     * "12.3% (7°)", the way grades are posted on roads and trails. Steeper than that, a
     * percent such as 488% looks wrong to most people (they read 100% as vertical), so it
     * shows the angle with a plain word: "52° (very steep)" up to 60 degrees, then
     * "78° (cliff)". The CSV download keeps the real percent.
     */
    terrainSteepText(percent: number): string {
        const angle = Math.abs(slopeDegrees(percent));
        let degrees: string;
        try {
            degrees = new Intl.NumberFormat(__locale(), { maximumFractionDigits: 0 }).format(angle);
        } catch (_) { degrees = String(Math.round(angle)); }
        if (Math.abs(percent) >= 100) return this.t(angle > 60 ? 'terrainSlopeCliff' : 'terrainSlopeVerySteep', { degrees });
        return this.t('terrainSlopeAngle', { percent: this.terrainPercent(percent), degrees });
    }

    /** End elevation minus start elevation in words: "1,084 feet down". */
    terrainNetText(stats: TerrainStats, m: MeasurementRecord): string {
        const net = stats.endElevation - stats.startElevation;
        if (Math.abs(net) < 0.05) return this.t('terrainSlopeLevel');
        const value = this.terrainElevationText(Math.abs(net), m);
        return net < 0 ? this.t('terrainNetDown', { value }) : this.t('terrainNetUp', { value });
    }

    /** What the profile cursor says: distance from the start, elevation and slope there. */
    describeProfilePoint(m: MeasurementRecord, profile: ProfilePoint[], grades: number[], index: number): string {
        const p = profile[index];
        if (!p) return '';
        return this.t('terrainProfileReadout', {
            distance: this.terrainLength(p.d, m),
            elevation: this.terrainElevationText(p.z, m),
            slope: this.terrainSlopeText(grades[index] || 0)
        });
    }

    /** The measured line's vertices in the map's own coordinates, to place the profile marker. */
    measurementXY(m: MeasurementRecord): number[][] | null {
        const g = m.geometry;
        if (!g) return null;
        if (Array.isArray(g.paths) && g.paths[0]) return g.paths[0];
        if (Array.isArray(g.rings) && g.rings[0]) return g.rings[0];
        return null;
    }

    profileMarker: any = null;
    profileMarkerFor: string | null = null;

    clearProfileMarker(): void {
        const view = this.state.jimuMapView && this.state.jimuMapView.view;
        try { if (this.profileMarker && view && view.graphics) view.graphics.remove(this.profileMarker); } catch (_) { /* the view is gone */ }
        this.profileMarker = null;
        this.profileMarkerFor = null;
    }

    /** Show (or move, or with -1 remove) the dot on the map for the profile cursor. */
    setProfileCursor = (index: number): void => {
        const id = this.state.detailViewMeasurementId;
        const m = id ? this.state.measurements.find(x => x.id === id) : null;
        const entry = m ? this.terrainFor(m) : null;
        const p = entry && entry.profile ? entry.profile[index] : null;
        const view = this.state.jimuMapView && this.state.jimuMapView.view;
        if (!m || !p || index < 0 || !view || !this.Graphic || !this.Point) { this.clearProfileMarker(); return; }
        const xy = this.measurementXY(m);
        const at = xy ? positionAlong(pathOf(m), xy, p.d) : null;
        const point = at
            ? new this.Point({ x: at[0], y: at[1], spatialReference: m.geometry.spatialReference })
            : new this.Point({ longitude: p.lon, latitude: p.lat });
        if (this.profileMarker && this.profileMarkerFor === m.id) {
            this.profileMarker.geometry = point;
            return;
        }
        this.clearProfileMarker();
        this.profileMarker = new this.Graphic({
            geometry: point,
            symbol: { type: 'simple-marker', style: 'circle', size: 12, color: m.color || [0, 122, 194], outline: { color: [255, 255, 255], width: 2 } }
        });
        this.profileMarkerFor = m.id;
        view.graphics.add(this.profileMarker);
    };

    /** Download the profile readings as a CSV: distance, elevation, slope and position. */
    exportProfileCsv(m: MeasurementRecord): void {
        const entry = this.terrainFor(m);
        if (!entry || !entry.profile || entry.profile.length === 0) return;
        this.beacon?.action('terrain-csv');
        const blob = new Blob([profileCsv(entry.profile, entry.grades || [])], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.setAttribute('href', url);
        link.setAttribute('download', `${m.label.replace(/\s+/g, '_')}_profile.csv`);
        link.click();
        URL.revokeObjectURL(url);
    }

    /** The Terrain block in the detail view: a button, the profile graph, then the figures. */
    renderTerrain(m: MeasurementRecord): React.ReactNode {
        if (!this.terrainOn()) return null;
        const entry = this.terrainFor(m);
        const stats = entry?.status === 'done' ? entry.stats : null;
        const profile = entry?.status === 'done' && entry.profile ? entry.profile : [];
        const grades = entry?.status === 'done' && entry.grades ? entry.grades : [];
        const isPoint = m.type === 'point';
        const zUnit = elevationUnit(m.linearUnit);
        const row = (key: string, label: string, value: string) => (
            <div className="detail-stat" key={key}>
                <div className="detail-stat-label">{label}</div>
                <div className="detail-stat-value">{value}</div>
            </div>
        );
        return (
            <div className="detail-segments" role="group" aria-label={this.t('terrainTitle')}>
                <div className="detail-segments-header">
                    <span>{this.t('terrainTitle')}</span>
                    <button
                        type="button"
                        className="detail-action-button"
                        disabled={entry?.status === 'loading'}
                        onClick={() => { void this.loadTerrain(m); }}
                    >
                        {stats ? this.t('terrainRefresh') : this.t('terrainGet')}
                    </button>
                </div>
                <div role="status" aria-live="polite">
                    {entry?.status === 'loading' && <p className="empty-hint">{this.t('terrainLoading')}</p>}
                    {entry?.status === 'error' && <p className="empty-hint">{this.t('terrainFailed')}</p>}
                    {stats && stats.grade && !isPoint && (
                        <p className="empty-hint" style={{ fontWeight: 600 }}>
                            {stats.grade.passes
                                ? this.t('terrainGradePass', { limit: this.terrainPercent(stats.grade.limitPercent) })
                                : this.t('terrainGradeFail', { limit: this.terrainPercent(stats.grade.limitPercent), length: this.terrainLength(stats.grade.lengthOver, m) })}
                        </p>
                    )}
                </div>
                {stats && !isPoint && profile.length > 1 && (
                    <ElevationProfile
                        profile={profile}
                        grades={grades}
                        zFactor={this.convertLinearValue(1, 'meters', zUnit)}
                        dFactor={this.convertLinearValue(1, 'meters', m.linearUnit)}
                        zUnit={this.getUnitName(zUnit)}
                        dUnit={this.getUnitName(m.linearUnit)}
                        describe={(index: number) => this.describeProfilePoint(m, profile, grades, index)}
                        labels={{
                            title: this.t('terrainProfileTitle'),
                            hint: this.t('terrainProfileHint'),
                            keys: this.t('terrainProfileKeys'),
                            legend: this.t('terrainLegend'),
                            bands: {
                                flat: this.t('terrainBandFlat'),
                                gentle: this.t('terrainBandGentle'),
                                moderate: this.t('terrainBandModerate'),
                                steep: this.t('terrainBandSteep'),
                                severe: this.t('terrainBandSevere')
                            }
                        }}
                        onCursor={this.setProfileCursor}
                    />
                )}
                {stats && isPoint && (
                    <div className="detail-stats">{row('z', this.t('terrainElevation'), this.terrainElevationText(stats.startElevation, m))}</div>
                )}
                {stats && !isPoint && (
                    <div className="detail-stats">
                        {row('ground', this.t('terrainGroundLength'), this.terrainGround(stats, m))}
                        {row('net', this.t('terrainNet'), this.terrainNetText(stats, m))}
                        {row('climb', this.t('terrainClimb'), this.terrainElevationText(stats.climb, m))}
                        {row('drop', this.t('terrainDrop'), this.terrainElevationText(stats.drop, m))}
                        {row('start', this.t('terrainStartElevation'), this.terrainElevationText(stats.startElevation, m))}
                        {row('end', this.t('terrainEndElevation'), this.terrainElevationText(stats.endElevation, m))}
                        {row('high', this.t('terrainHighest'), this.terrainElevationText(stats.maxElevation, m))}
                        {row('low', this.t('terrainLowest'), this.terrainElevationText(stats.minElevation, m))}
                        {row('avg', this.t('terrainAverageSlope'), this.terrainSlopeText(stats.averageSlopePercent))}
                        {row('steep', this.t('terrainSteepestSlope'), this.terrainSteepText(stats.steepestSlopePercent))}
                    </div>
                )}
                {stats && !isPoint && profile.length > 1 && (
                    <button type="button" className="detail-action-button" onClick={() => { this.exportProfileCsv(m); }}>
                        {this.t('terrainProfileCsv')}
                    </button>
                )}
                {stats && <p className="empty-hint">{this.t('terrainNote', { count: String(stats.samples) })}</p>}
            </div>
        );
    }

    openDetailView(id: string) {
        // In select mode a card click toggles selection instead of drilling in
        if (this.state.selectMode) {
            this.toggleSelected(id);
            return;
        }
        // The detail view takes the whole pane, so a drawing tool left on (it stays on after
        // each measurement by default) is put away first. Otherwise the tools stay on screen.
        this.stopActiveToolForDetail();
        const scrollTop = this.listScrollRef ? this.listScrollRef.scrollTop : 0;
        this.setState({
            detailViewMeasurementId: id,
            listScrollTop: scrollTop,
            // Close any open inline elements so we don't carry transient UI state into the detail view
            colorPickerForId: null,
            renamingMeasurementId: null,
            exportDropdownOpen: {},
            overflowDropdownOpen: {}
        });
    }

    /** Turn off whichever tool is on, without starting another. A shape half drawn is dropped; an edit in progress is kept. */
    stopActiveToolForDetail() {
        const tool = this.state.currentTool;
        if (!tool) return;
        if (tool === 'edit') { this.stopEditingVertices(); return; }
        this.setState({ currentTool: null, liveMeasurement: null, editingMeasurementId: null });
        try { this.state.sketchWidget?.cancel(); } catch (_) { /* nothing to cancel */ }
        this.clearLiveLabel();
        if (typeof this.cleanupTriangleHandlers === 'function') this.cleanupTriangleHandlers();
    }

    /** Return to the list view and restore the scroll position. */
    exitDetailView() {
        const scrollTop = this.state.listScrollTop;
        this.setState({
            detailViewMeasurementId: null,
            colorPickerForId: null,
            renamingMeasurementId: null,
            exportDropdownOpen: {},
            overflowDropdownOpen: {}
        }, () => {
            // Restore scroll on next paint so the container has time to re-render
            requestAnimationFrame(() => {
                if (this.listScrollRef) this.listScrollRef.scrollTop = scrollTop;
            });
        });
    }

    toggleSegmentLabels() {
        const newShowSegmentLabels = !this.state.showSegmentLabels;

        this.setState({ showSegmentLabels: newShowSegmentLabels }, () => {
            if (newShowSegmentLabels) {
                // Re-add segment labels for all measurements
                this.state.measurements.forEach(measurement => {
                    if (measurement.geometry.type !== 'point') {
                        this.refreshSingleMeasurementLabels(measurement);
                    }
                });
            } else {
                // Remove all segment labels
                const segmentLabels = this.labelLayer.graphics.filter(g =>
                    g.attributes && g.attributes.labelType === 'segment'
                );
                segmentLabels.forEach(label => this.labelLayer.remove(label));
            }
        });
    }

    toggleOffsetSegmentLabels() {
        const next = !this.state.offsetSegmentLabels;
        this.setState({ offsetSegmentLabels: next }, () => {
            // Rebuild the labels so every segment label picks up the new placement
            this.state.measurements.forEach(measurement => {
                if (measurement.geometry && measurement.geometry.type !== 'point') {
                    this.refreshSingleMeasurementLabels(measurement);
                }
            });
        });
    }

    toggleTooltips() {
        const newShowTooltips = !this.state.showTooltips;

        this.setState({ showTooltips: newShowTooltips }, () => {
            // Update the sketch widget's tooltip options
            this.applyTooltipOptions();
            if (!newShowTooltips) this.hideCoordinateReadout();
        });
    }

    toggleSnapping() {
        const newEnableSnapping = !this.state.enableSnapping;

        this.setState({ enableSnapping: newEnableSnapping }, () => {
            this.updateSnappingConfiguration(newEnableSnapping);
        });
    }

    /**
     * view.goTo with cancellation: a new navigation cancels the one still running, and unmounting
     * cancels whatever is left. A cancelled or interrupted navigation is not an error.
     */
    navigateTo(target: any, options: any = {}): Promise<void> {
        const view = this.state.jimuMapView && this.state.jimuMapView.view;
        if (!view) return Promise.resolve();
        if (this.navAbort) this.navAbort.abort();
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        this.navAbort = controller;
        const opts = controller ? { ...options, signal: controller.signal } : options;
        return Promise.resolve(view.goTo(target, opts))
            .catch((error: any) => {
                const name = error && (error.name || '');
                if (name === 'AbortError' || name === 'view:goto-interrupted') return;
                console.warn('Map navigation failed:', error);
            })
            .finally(() => { if (this.navAbort === controller) this.navAbort = null; });
    }

    zoomToMeasurement(measurement: MeasurementRecord) {
        if (this.state.jimuMapView && measurement.graphic) {
            this.navigateTo({
                target: measurement.graphic,
                scale: this.state.jimuMapView.view.scale / 2
            });
        }
    }

    exportAllToJSON() {
        const config = this.props.config || {};
        const includeTimestamp = config.includeTimestampInExport !== false;

        const exportData = this.state.measurements.map(m => ({
            label: m.label,
            type: m.type,
            timestamp: m.timestamp.toISOString(),
            coordinates: m.coordinates || null,
            distance: m.totalDistance,
            area: m.totalArea,
            perimeter: m.perimeter,
            radius: m.radius,
            linearUnit: m.linearUnit,
            areaUnit: m.areaUnit,
            segments: m.segments
        }));

        const dataStr = JSON.stringify(exportData, null, 2);
        const dataUri = 'data:application/json;charset=utf-8,' + encodeURIComponent(dataStr);

        const timestamp = includeTimestamp ? `_${new Date().toISOString().split('T')[0]}` : '';
        const exportFileDefaultName = `measurements${timestamp}.json`;

        const linkElement = document.createElement('a');
        linkElement.setAttribute('href', dataUri);
        linkElement.setAttribute('download', exportFileDefaultName);
        linkElement.click();
    }

    exportMeasurementToJSON(measurement: MeasurementRecord) {
        const config = this.props.config || {};
        const includeTimestamp = config.includeTimestampInExport !== false;

        const exportData = {
            label: measurement.label,
            type: measurement.type,
            timestamp: measurement.timestamp.toISOString(),
            coordinates: measurement.coordinates || null,
            distance: measurement.totalDistance,
            area: measurement.totalArea,
            perimeter: measurement.perimeter,
            radius: measurement.radius,
            sideLength: measurement.sideLength,
            linearUnit: measurement.linearUnit,
            areaUnit: measurement.areaUnit,
            segments: measurement.segments
        };

        const dataStr = JSON.stringify(exportData, null, 2);
        const dataUri = 'data:application/json;charset=utf-8,' + encodeURIComponent(dataStr);

        const timestamp = includeTimestamp ? `_${new Date().toISOString().split('T')[0]}` : '';
        const exportFileDefaultName = `${measurement.label.replace(/\s+/g, '_')}${timestamp}.json`;

        const linkElement = document.createElement('a');
        linkElement.setAttribute('href', dataUri);
        linkElement.setAttribute('download', exportFileDefaultName);
        linkElement.click();
    }

    getSymbologyProperties(measurement: MeasurementRecord): any {
        const symbology: any = {};
        const color = measurement.color;

        const typeLabels = {
            'point': 'Point',
            'distance': 'Line',
            'area': 'Area',
            'circle': 'Circle'
        };

        symbology.description = `${typeLabels[measurement.type] || measurement.type} measurement`;

        if (measurement.type === 'point') {
            symbology.marker_color = color;
            symbology.marker_size = 12;
            symbology.marker_symbol = 'circle';
            symbology.stroke = '#ffffff';
            symbology.stroke_width = 2;
        } else if (measurement.type === 'distance') {
            symbology.stroke = color;
            symbology.stroke_width = 3;
            symbology.stroke_opacity = 1;
        } else if (measurement.type === 'area' || measurement.type === 'circle' || measurement.type === 'triangle') {
            symbology.fill = color;
            symbology.fill_opacity = 0.3;
            symbology.stroke = color;
            symbology.stroke_width = 2;
        }

        return symbology;
    }

    /** Build the GeoJSON FeatureCollection for the given measurements.
     *  Shared by file export and session persistence so the two formats never drift. */
    buildGeoJSONFeatureCollection(measurements: MeasurementRecord[]) {
        const features = measurements.map(measurement => {
            const symbologyProps = this.getSymbologyProperties(measurement);
            return {
                type: "Feature",
                properties: {
                    id: measurement.id,
                    name: measurement.label,
                    label: measurement.label,
                    measurementType: measurement.type,
                    type: measurement.type,
                    timestamp: measurement.timestamp.toISOString(),
                    created: measurement.timestamp.toISOString(),
                    color: measurement.color,
                    linearUnit: measurement.linearUnit,
                    areaUnit: measurement.areaUnit,
                    totalDistance: measurement.totalDistance,
                    totalArea: measurement.totalArea,
                    perimeter: measurement.perimeter,
                    radius: measurement.radius,
                    sideLength: measurement.sideLength,
                    coordinates: measurement.coordinates,
                    segments: measurement.segments,
                    ...symbologyProps
                },
                geometry: measurement.geojson.geometry
            };
        });
        return {
            type: "FeatureCollection",
            features: features,
            crs: {
                type: "name",
                properties: {
                    name: "EPSG:4326"
                }
            }
        };
    }

    // ==================== Session persistence (localStorage) ====================
    // Gated behind config.enablePersistence. Measurements are stored as the same
    // GeoJSON FeatureCollection the export/import round trip already uses, under
    // a key scoped to this widget instance, so multiple widgets never collide.

    private get persistenceKey(): string {
        return `enhanced-measurement-session-${this.props.id}`;
    }

    private persistenceEnabled(): boolean {
        const config = this.props.config || {};
        return config.enablePersistence === true && typeof window !== 'undefined' && !!window.localStorage;
    }

    /** Debounced save. Called from componentDidUpdate whenever measurements change. */
    schedulePersist() {
        if (!this.persistenceEnabled()) return;
        if (this.persistTimer) clearTimeout(this.persistTimer);
        this.persistTimer = setTimeout(() => {
            this.persistTimer = null;
            try {
                if (this.state.measurements.length === 0) {
                    window.localStorage.removeItem(this.persistenceKey);
                    return;
                }
                const fc = this.buildGeoJSONFeatureCollection(this.state.measurements);
                window.localStorage.setItem(this.persistenceKey, JSON.stringify(fc));
            } catch (err) {
                // Quota errors and private-browsing failures are non-fatal; persistence
                // silently degrades to session-only behavior.
                console.debug('Session persistence save failed:', err);
            }
        }, 800);
    }

    /** Check storage for a saved session; if found, surface the restore banner. */
    checkForSavedSession() {
        if (!this.persistenceEnabled()) return;
        try {
            const raw = window.localStorage.getItem(this.persistenceKey);
            if (!raw) return;
            const fc = JSON.parse(raw);
            const count = Array.isArray(fc?.features) ? fc.features.length : 0;
            if (count > 0) {
                this.safeSetState({ restoreBannerCount: count });
            }
        } catch (err) {
            console.debug('Session persistence read failed:', err);
        }
    }

    /** Restore the saved session through the normal GeoJSON import path (silently). */
    restoreSavedSession() {
        try {
            const raw = window.localStorage.getItem(this.persistenceKey);
            if (!raw) {
                this.setState({ restoreBannerCount: null });
                return;
            }
            const fc = JSON.parse(raw);
            this.setState({ restoreBannerCount: null }, () => {
                this.importGeoJSON(fc, { silent: true });
            });
        } catch (err) {
            console.debug('Session restore failed:', err);
            this.setState({ restoreBannerCount: null });
        }
    }

    /** Dismiss the banner and clear the stored session so it never re-prompts. */
    dismissSavedSession() {
        try {
            window.localStorage.removeItem(this.persistenceKey);
        } catch (err) { /* non-fatal */ }
        this.setState({ restoreBannerCount: null });
    }

    // ==================== End session persistence ====================

    exportAllToGeoJSON() {
        const config = this.props.config || {};
        const includeTimestamp = config.includeTimestampInExport !== false;

        const geoJSON = this.buildGeoJSONFeatureCollection(this.state.measurements);

        const dataStr = JSON.stringify(geoJSON, null, 2);
        const dataUri = 'data:application/geo+json;charset=utf-8,' + encodeURIComponent(dataStr);
        const timestamp = includeTimestamp ? `_${new Date().toISOString().split('T')[0]}` : '';
        const exportFileDefaultName = `measurements${timestamp}.geojson`;

        const linkElement = document.createElement('a');
        linkElement.setAttribute('href', dataUri);
        linkElement.setAttribute('download', exportFileDefaultName);
        linkElement.click();
    }

    handleGeoJSONImport(event: React.ChangeEvent<HTMLInputElement>) {
        const file = event.target.files?.[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const geoJSON = JSON.parse(e.target?.result as string);
                this.importGeoJSON(geoJSON);
            } catch (error) {
                console.error('Error parsing GeoJSON:', error);
                this.safeSetState({
                    showImportErrorDialog: true,
                    importErrorMessage: 'Could not read this file. Please check that it is valid GeoJSON.'
                });
            }
        };
        reader.onerror = () => {
            this.safeSetState({
                showImportErrorDialog: true,
                importErrorMessage: 'Failed to read the file. It may be empty or unreadable.'
            });
        };
        reader.readAsText(file);

        // Clear the input so the same file can be selected again
        event.target.value = '';
    }

    async importGeoJSON(geoJSON: any, opts: { silent?: boolean } = {}) {
        try {
            let features = [];

            // Handle both FeatureCollection and single Feature
            if (geoJSON.type === 'FeatureCollection') {
                features = geoJSON.features;
            } else if (geoJSON.type === 'Feature') {
                features = [geoJSON];
            } else {
                throw new Error('Invalid GeoJSON format');
            }

            const importedMeasurements: MeasurementRecord[] = [];

            for (const feature of features) {
                const props = feature.properties;
                const geometry = feature.geometry;

                // Create Esri geometry from GeoJSON
                let esriGeometry;
                if (geometry.type === 'Point') {
                    esriGeometry = new this.Point({
                        longitude: geometry.coordinates[0],
                        latitude: geometry.coordinates[1]
                    });
                } else if (geometry.type === 'LineString') {
                    const paths = [geometry.coordinates.map(coord => [
                        this.webMercatorUtils.lngLatToXY(coord[0], coord[1])[0],
                        this.webMercatorUtils.lngLatToXY(coord[0], coord[1])[1]
                    ])];
                    esriGeometry = new this.Polyline({
                        paths,
                        spatialReference: { wkid: 102100 } // Web Mercator
                    });
                } else if (geometry.type === 'Polygon') {
                    const rings = geometry.coordinates.map(ring =>
                        ring.map(coord => [
                            this.webMercatorUtils.lngLatToXY(coord[0], coord[1])[0],
                            this.webMercatorUtils.lngLatToXY(coord[0], coord[1])[1]
                        ])
                    );
                    esriGeometry = new this.Polygon({
                        rings,
                        spatialReference: { wkid: 102100 } // Web Mercator
                    });
                }

                // Create graphic
                const graphic = new this.Graphic({
                    geometry: esriGeometry,
                    symbol: this.createSymbol(esriGeometry.type, props.color || this.colorPalette[0]),
                    attributes: {
                        measurementId: props.id
                    }
                });

                // Add to sketch layer
                this.sketchLayer.add(graphic);
                // Create measurement record
                const measurement: MeasurementRecord = {
                    id: props.id || `imported-${Date.now()}-${Math.random()}`,
                    type: props.measurementType,
                    timestamp: props.timestamp ? new Date(props.timestamp) : new Date(),
                    segments: props.segments || [],
                    totalDistance: props.totalDistance,
                    totalArea: props.totalArea,
                    perimeter: props.perimeter,
                    radius: props.radius,
                    coordinates: props.coordinates,
                    linearUnit: props.linearUnit || this.state.currentLinearUnit,
                    areaUnit: props.areaUnit || this.state.currentAreaUnit,
                    label: props.label || __t("importedMeasurementType", { measurementType: props.measurementType }),
                    geometry: esriGeometry,
                    geojson: { type: 'Feature', geometry, properties: props },
                    graphic: graphic,
                    color: props.color || this.colorPalette[0]
                };

                importedMeasurements.push(measurement);

                // Update measurement count for future measurements
                this.measurementCount = Math.max(this.measurementCount,
                    parseInt(measurement.label.match(/\d+/)?.[0] || '0'));
            }

            // Update state with imported measurements
            this.setState(prevState => ({
                measurements: [...prevState.measurements, ...importedMeasurements]
            }), () => {
                // Always add main measurement labels for all imported measurements
                importedMeasurements.forEach(measurement => {
                    this.addMeasurementLabel(measurement.geometry, measurement);
                });

                // Zoom to extent of imported features
                if (importedMeasurements.length > 0 && this.state.jimuMapView) {
                    const graphics = importedMeasurements.map(m => m.graphic).filter(g => g);
                    if (graphics.length > 0) {
                        this.navigateTo(graphics, {
                            duration: 1000,
                            easing: 'ease-in-out'
                        });
                    }
                }
            });

            if (!opts.silent) {
                this.setState({
                    showImportSuccessDialog: true,
                    importSuccessMessage: `Successfully imported ${importedMeasurements.length} measurement(s)`
                });
            }

        } catch (error) {
            console.error('Error importing GeoJSON:', error);
            this.setState({
                showImportSuccessDialog: true,
                importSuccessMessage: 'Error importing GeoJSON. Please check the file format and try again.'
            });
        }
    }

    exportMeasurementToCSV(measurement: MeasurementRecord) {
        this.beacon?.action('export-csv', 'single');
        const config = this.props.config || {};
        const includeTimestamp = config.includeTimestampInExport !== false;

        let csvContent = '';

        if (measurement.type === 'point') {
            // Header for point
            csvContent += 'Measurement Label,Type,Date,Latitude,Longitude,X,Y\n';
            csvContent += `"${measurement.label}","${measurement.type}","${measurement.timestamp.toLocaleString(__locale())}","${measurement.coordinates.lat.toFixed(6)}","${measurement.coordinates.lon.toFixed(6)}","${measurement.coordinates.x.toFixed(2)}","${measurement.coordinates.y.toFixed(2)}"\n`;
        } else if (measurement.type === 'distance') {
            // Header
            csvContent += 'Measurement Label,Type,Date,Total Distance,Unit\n';
            csvContent += `"${measurement.label}","${measurement.type}","${measurement.timestamp.toLocaleString(__locale())}","${this.formatValueInvariant(measurement.totalDistance)}","${measurement.linearUnit}"\n\n`;

            // Segments header
            csvContent += 'Segment #,Segment Label,Distance,Start X,Start Y,End X,End Y\n';

            // Segments data
            measurement.segments.forEach((segment, index) => {
                const startX = this.getSegmentCoordValue(segment.startPoint, 'x');
                const startY = this.getSegmentCoordValue(segment.startPoint, 'y');
                const endX = this.getSegmentCoordValue(segment.endPoint, 'x');
                const endY = this.getSegmentCoordValue(segment.endPoint, 'y');
                csvContent += `${index + 1},"${segment.label}","${this.formatValueInvariant(segment.distance)}","${startX.toFixed(6)}","${startY.toFixed(6)}","${endX.toFixed(6)}","${endY.toFixed(6)}"\n`;
            });
        } else if (measurement.type === 'circle') {
            // Header for circle
            csvContent += 'Measurement Label,Type,Date,Radius,Linear Unit,Area,Area Unit,Circumference,Center Latitude,Center Longitude\n';
            csvContent += `"${measurement.label}","${measurement.type}","${measurement.timestamp.toLocaleString(__locale())}","${this.formatValueInvariant(measurement.radius)}","${measurement.linearUnit}","${this.formatValueInvariant(measurement.totalArea)}","${measurement.areaUnit}","${this.formatValueInvariant(measurement.perimeter)}","${measurement.coordinates.lat.toFixed(6)}","${measurement.coordinates.lon.toFixed(6)}"\n`;
        } else if (measurement.type === 'triangle') {
            // Header for triangle
            csvContent += 'Measurement Label,Type,Date,Side Length,Linear Unit,Total Area,Area Unit,Perimeter\n';
            csvContent += `"${measurement.label}","${measurement.type}","${measurement.timestamp.toLocaleString(__locale())}","${this.formatValueInvariant(measurement.sideLength)}","${measurement.linearUnit}","${this.formatValueInvariant(measurement.totalArea)}","${measurement.areaUnit}","${this.formatValueInvariant(measurement.perimeter)}"\n\n`;

            // Perimeter segments header
            if (measurement.segments && measurement.segments.length > 0) {
                csvContent += 'Edge #,Edge Label,Distance,Start X,Start Y,End X,End Y\n';

                // Segments data
                measurement.segments.forEach((segment, index) => {
                    const startX = this.getSegmentCoordValue(segment.startPoint, 'x');
                    const startY = this.getSegmentCoordValue(segment.startPoint, 'y');
                    const endX = this.getSegmentCoordValue(segment.endPoint, 'x');
                    const endY = this.getSegmentCoordValue(segment.endPoint, 'y');
                    csvContent += `${index + 1},"${segment.label}","${this.formatValueInvariant(segment.distance)}","${startX.toFixed(6)}","${startY.toFixed(6)}","${endX.toFixed(6)}","${endY.toFixed(6)}"\n`;
                });
            }
        } else {
            // Header for area
            csvContent += 'Measurement Label,Type,Date,Total Area,Area Unit,Perimeter,Linear Unit\n';
            csvContent += `"${measurement.label}","${measurement.type}","${measurement.timestamp.toLocaleString(__locale())}","${this.formatValueInvariant(measurement.totalArea)}","${measurement.areaUnit}","${this.formatValueInvariant(measurement.perimeter)}","${measurement.linearUnit}"\n\n`;

            // Perimeter segments header
            if (measurement.segments && measurement.segments.length > 0) {
                csvContent += 'Edge #,Edge Label,Distance,Start X,Start Y,End X,End Y\n';

                // Segments data
                measurement.segments.forEach((segment, index) => {
                    const startX = this.getSegmentCoordValue(segment.startPoint, 'x');
                    const startY = this.getSegmentCoordValue(segment.startPoint, 'y');
                    const endX = this.getSegmentCoordValue(segment.endPoint, 'x');
                    const endY = this.getSegmentCoordValue(segment.endPoint, 'y');
                    csvContent += `${index + 1},"${segment.label}","${this.formatValueInvariant(segment.distance)}","${startX.toFixed(6)}","${startY.toFixed(6)}","${endX.toFixed(6)}","${endY.toFixed(6)}"\n`;
                });
            }
        }

        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.setAttribute('href', url);
        const timestamp = includeTimestamp ? `_${new Date().toISOString().split('T')[0]}` : '';
        link.setAttribute('download', `${measurement.label.replace(/\s+/g, '_')}${timestamp}.csv`);
        link.click();
        URL.revokeObjectURL(url);
    }

    exportAllToCSV() {
        this.beacon?.action('export-csv', 'all');
        const config = this.props.config || {};
        const includeTimestamp = config.includeTimestampInExport !== false;

        let csvContent = 'Measurement Label,Type,Date,Value 1,Unit 1,Value 2,Unit 2,Segments Count\n';

        this.state.measurements.forEach(measurement => {
            const segmentCount = measurement.segments?.length || 0;
            if (measurement.type === 'point') {
                csvContent += `"${measurement.label}","${measurement.type}","${measurement.timestamp.toLocaleString(__locale())}","${measurement.coordinates.lat.toFixed(6)}","Lat","${measurement.coordinates.lon.toFixed(6)}","Lon","0"\n`;
            } else if (measurement.type === 'distance') {
                csvContent += `"${measurement.label}","${measurement.type}","${measurement.timestamp.toLocaleString(__locale())}","${this.formatValueInvariant(measurement.totalDistance)}","${measurement.linearUnit}","","","${segmentCount}"\n`;
            } else if (measurement.type === 'circle') {
                csvContent += `"${measurement.label}","${measurement.type}","${measurement.timestamp.toLocaleString(__locale())}","${this.formatValueInvariant(measurement.radius)}","${measurement.linearUnit} (radius)","${this.formatValueInvariant(measurement.perimeter)}","${measurement.linearUnit} (circumference)","0"\n`;
            } else {
                csvContent += `"${measurement.label}","${measurement.type}","${measurement.timestamp.toLocaleString(__locale())}","${this.formatValueInvariant(measurement.totalArea)}","${measurement.areaUnit}","${this.formatValueInvariant(measurement.perimeter)}","${measurement.linearUnit}","${segmentCount}"\n`;
            }
        });

        // Add detailed segment breakdown
        csvContent += '\n\nDETAILED SEGMENT BREAKDOWN\n';
        csvContent += 'Measurement,Segment/Edge #,Label,Distance,Start X,Start Y,End X,End Y\n';

        this.state.measurements.forEach(measurement => {
            if (measurement.segments && measurement.segments.length > 0) {
                measurement.segments.forEach((segment, index) => {
                    const startX = this.getSegmentCoordValue(segment.startPoint, 'x');
                    const startY = this.getSegmentCoordValue(segment.startPoint, 'y');
                    const endX = this.getSegmentCoordValue(segment.endPoint, 'x');
                    const endY = this.getSegmentCoordValue(segment.endPoint, 'y');
                    csvContent += `"${measurement.label}",${index + 1},"${segment.label}","${this.formatValueInvariant(segment.distance)}","${startX.toFixed(6)}","${startY.toFixed(6)}","${endX.toFixed(6)}","${endY.toFixed(6)}"\n`;
                });
            }
        });

        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.setAttribute('href', url);
        const timestamp = includeTimestamp ? `_${new Date().toISOString().split('T')[0]}` : '';
        link.setAttribute('download', `all_measurements${timestamp}.csv`);
        link.click();
        URL.revokeObjectURL(url);
    }

    async captureMeasurementScreenshot(measurement: MeasurementRecord): Promise<string | null> {
        if (!this.state.jimuMapView || !this.state.jimuMapView.view) return null;

        const view = this.state.jimuMapView.view;
        const originalExtent = view.extent.clone();

        try {
            // Calculate extent that encompasses the measurement with padding
            let targetExtent;
            if (measurement.geometry.type === 'point') {
                targetExtent = view.extent.clone();
                targetExtent = targetExtent.centerAt(measurement.geometry);
                targetExtent = targetExtent.expand(0.2);
            } else {
                targetExtent = measurement.geometry.extent.clone();
                targetExtent = targetExtent.expand(1.5);
            }

            await view.goTo(targetExtent, { animate: false });
            await new Promise(resolve => setTimeout(resolve, 800));

            const screenshot = await view.takeScreenshot({
                format: 'png',
                quality: 100,
                width: 2400,
                height: 1400
            });

            await view.goTo(originalExtent, { animate: false });

            return screenshot.dataUrl;
        } catch (error) {
            this.beacon?.error(error, 'export-pdf');
            console.error('Error capturing screenshot:', error);
            await view.goTo(originalExtent, { animate: false });
            return null;
        }
    }

    async exportMeasurementToPDF(measurement: MeasurementRecord) {
        this.beacon?.action('export-pdf', 'single');
        this.safeSetState({ isExportingPDF: true });
        await new Promise(resolve => setTimeout(resolve, 16));
        try {
            await this._doExportMeasurementToPDF(measurement);
        } finally {
            this.safeSetState({ isExportingPDF: false });
        }
    }

    async _doExportMeasurementToPDF(measurement: MeasurementRecord) {
        const doc = new jsPDF();
        const pageWidth = doc.internal.pageSize.getWidth();
        const pageHeight = doc.internal.pageSize.getHeight();
        let yPos = 15;

        // Title
        doc.setFontSize(20);
        doc.setFont('helvetica', 'bold');
        doc.text(this.pdfT('measurementReport'), pageWidth / 2, yPos, { align: 'center' });
        yPos += 12;

        // Measurement Label
        doc.setFontSize(16);
        doc.setTextColor(measurement.color);
        doc.text(measurement.label, pageWidth / 2, yPos, { align: 'center' });
        yPos += 10;

        // Reset color and font
        doc.setTextColor(0, 0, 0);
        doc.setFontSize(10);
        doc.setFont('helvetica', 'normal');

        // Date and Type
        doc.text(this.pdfField('date', measurement.timestamp.toLocaleString(__locale())), 20, yPos);
        yPos += 6;
        doc.text(this.pdfField('type', this.pdfTypeName(measurement.type)), 20, yPos);
        yPos += 10;

        // Capture and add screenshot full-width
        const screenshot = await this.captureMeasurementScreenshot(measurement);
        if (screenshot) {
            const imgWidth = pageWidth - 20;
            const imgHeight = (imgWidth * 7) / 12;
            doc.addImage(screenshot, 'PNG', 10, yPos, imgWidth, imgHeight, '', 'FAST');
            yPos += imgHeight + 8;
        }

        // Measurement Details
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.text(this.pdfT('measurementDetailsHeading'), 20, yPos);
        yPos += 7;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(10);

        if (measurement.type === 'point') {
            doc.text(this.pdfField('latitude', `${measurement.coordinates.lat.toFixed(6)}°`), 30, yPos);
            yPos += 6;
            doc.text(this.pdfField('longitude', `${measurement.coordinates.lon.toFixed(6)}°`), 30, yPos);
            yPos += 6;
            doc.text(this.pdfField('xWebMercator', measurement.coordinates.x.toFixed(2)), 30, yPos);
            yPos += 6;
            doc.text(this.pdfField('yWebMercator', measurement.coordinates.y.toFixed(2)), 30, yPos);
        } else if (measurement.type === 'distance') {
            doc.text(this.pdfField('totalDistance', this.pdfMeasure(measurement.totalDistance, measurement.linearUnit)), 30, yPos);
            yPos += 6;
            doc.text(this.pdfField('numberOfSegments', measurement.segments.length), 30, yPos);
            yPos += 10;

            // Segments
            if (measurement.segments.length > 0) {
                doc.setFont('helvetica', 'bold');
                doc.text(this.pdfT('segmentsHeading'), 20, yPos);
                yPos += 7;
                doc.setFont('helvetica', 'normal');

                measurement.segments.forEach((segment, index) => {
                    if (yPos > 270) {
                        doc.addPage();
                        yPos = 20;
                    }
                    doc.setFontSize(10);
                    doc.text(`${index + 1}. ${segment.label}`, 30, yPos);
                    yPos += 5;
                    doc.setFontSize(9);
                    doc.text(this.pdfField('distance', this.pdfMeasure(segment.distance, measurement.linearUnit)), 35, yPos);
                    yPos += 5;
                    doc.text(this.pdfField('start', this.formatSegmentCoords(segment.startPoint)), 35, yPos);
                    yPos += 5;
                    doc.text(this.pdfField('end', this.formatSegmentCoords(segment.endPoint)), 35, yPos);
                    yPos += 7;
                });
            }
        } else if (measurement.type === 'area') {
            doc.text(this.pdfField('totalArea', this.pdfMeasure(measurement.totalArea, measurement.areaUnit)), 30, yPos);
            yPos += 6;
            doc.text(this.pdfField('perimeter', this.pdfMeasure(measurement.perimeter, measurement.linearUnit)), 30, yPos);
            yPos += 6;
            doc.text(this.pdfField('numberOfEdges', measurement.segments.length), 30, yPos);
            yPos += 10;

            // Perimeter Edges
            if (measurement.segments.length > 0) {
                doc.setFont('helvetica', 'bold');
                doc.text(this.pdfT('perimeterEdgesHeading'), 20, yPos);
                yPos += 7;
                doc.setFont('helvetica', 'normal');

                measurement.segments.forEach((segment, index) => {
                    if (yPos > 270) {
                        doc.addPage();
                        yPos = 20;
                    }
                    doc.setFontSize(10);
                    doc.text(`${index + 1}. ${segment.label}`, 30, yPos);
                    yPos += 5;
                    doc.setFontSize(9);
                    doc.text(this.pdfField('distance', this.pdfMeasure(segment.distance, measurement.linearUnit)), 35, yPos);
                    yPos += 5;
                    doc.text(this.pdfField('start', this.formatSegmentCoords(segment.startPoint)), 35, yPos);
                    yPos += 5;
                    doc.text(this.pdfField('end', this.formatSegmentCoords(segment.endPoint)), 35, yPos);
                    yPos += 7;
                });
            }
        } else if (measurement.type === 'circle') {
            doc.text(this.pdfField('radius', this.pdfMeasure(measurement.radius, measurement.linearUnit)), 30, yPos);
            yPos += 6;
            doc.text(this.pdfField('area', this.pdfMeasure(measurement.totalArea, measurement.areaUnit)), 30, yPos);
            yPos += 6;
            doc.text(this.pdfField('circumference', this.pdfMeasure(measurement.perimeter, measurement.linearUnit)), 30, yPos);
            yPos += 6;
            doc.text(this.pdfField('centerLatitude', `${measurement.coordinates.lat.toFixed(6)}°`), 30, yPos);
            yPos += 6;
            doc.text(this.pdfField('centerLongitude', `${measurement.coordinates.lon.toFixed(6)}°`), 30, yPos);
        } else if (measurement.type === 'triangle') {
            doc.text(this.pdfField('sideLength', this.pdfMeasure(measurement.sideLength, measurement.linearUnit)), 30, yPos);
            yPos += 6;
            doc.text(this.pdfField('totalArea', this.pdfMeasure(measurement.totalArea, measurement.areaUnit)), 30, yPos);
            yPos += 6;
            doc.text(this.pdfField('perimeter', this.pdfMeasure(measurement.perimeter, measurement.linearUnit)), 30, yPos);
            yPos += 6;
            doc.text(this.pdfField('numberOfEdges', measurement.segments.length), 30, yPos);
            yPos += 10;

            // Perimeter Edges
            if (measurement.segments.length > 0) {
                doc.setFont('helvetica', 'bold');
                doc.text(this.pdfT('perimeterEdgesHeading'), 20, yPos);
                yPos += 7;
                doc.setFont('helvetica', 'normal');

                measurement.segments.forEach((segment, index) => {
                    if (yPos > 270) {
                        doc.addPage();
                        yPos = 20;
                    }
                    doc.setFontSize(10);
                    doc.text(`${index + 1}. ${segment.label}`, 30, yPos);
                    yPos += 5;
                    doc.setFontSize(9);
                    doc.text(this.pdfField('distance', this.pdfMeasure(segment.distance, measurement.linearUnit)), 35, yPos);
                    yPos += 5;
                    doc.text(this.pdfField('start', this.formatSegmentCoords(segment.startPoint)), 35, yPos);
                    yPos += 5;
                    doc.text(this.pdfField('end', this.formatSegmentCoords(segment.endPoint)), 35, yPos);
                    yPos += 7;
                });
            }

        }
        // Footer
        const pageCount = doc.internal.pages.length - 1;
        for (let i = 1; i <= pageCount; i++) {
            doc.setPage(i);
            doc.setFontSize(8);
            doc.setTextColor(128);
            doc.text(this.pdfT('pdfFooterGeneratedPage', { date: new Date().toLocaleString(__locale()), page: i, pages: pageCount }), pageWidth / 2, pageHeight - 5, { align: 'center' });
        }

        // Save
        const config = this.props.config || {};
        const includeTimestamp = config.includeTimestampInExport !== false;
        const timestamp = includeTimestamp ? `_${new Date().toISOString().split('T')[0]}` : '';
        doc.save(`${measurement.label.replace(/\s+/g, '_')}${timestamp}.pdf`);
    }

    exportMeasurementToGeoJSON(measurement: MeasurementRecord) {
        const config = this.props.config || {};
        const includeTimestamp = config.includeTimestampInExport !== false;

        const symbologyProps = this.getSymbologyProperties(measurement);
        const feature = {
            type: "Feature",
            properties: {
                id: measurement.id,
                name: measurement.label,
                label: measurement.label,
                measurementType: measurement.type,
                type: measurement.type,
                timestamp: measurement.timestamp.toISOString(),
                created: measurement.timestamp.toISOString(),
                color: measurement.color,
                linearUnit: measurement.linearUnit,
                areaUnit: measurement.areaUnit,
                totalDistance: measurement.totalDistance,
                totalArea: measurement.totalArea,
                perimeter: measurement.perimeter,
                radius: measurement.radius,
                sideLength: measurement.sideLength,
                coordinates: measurement.coordinates,
                segments: measurement.segments,
                ...symbologyProps
            },
            geometry: measurement.geojson.geometry
        };

        const geoJSON = {
            type: "FeatureCollection",
            features: [feature],
            crs: {
                type: "name",
                properties: {
                    name: "EPSG:4326"
                }
            }
        };

        const dataStr = JSON.stringify(geoJSON, null, 2);
        const dataUri = 'data:application/geo+json;charset=utf-8,' + encodeURIComponent(dataStr);
        const timestamp = includeTimestamp ? `_${new Date().toISOString().split('T')[0]}` : '';
        const exportFileDefaultName = `${measurement.label.replace(/\s+/g, '_')}${timestamp}.geojson`;

        const linkElement = document.createElement('a');
        linkElement.setAttribute('href', dataUri);
        linkElement.setAttribute('download', exportFileDefaultName);
        linkElement.click();
    }

    async exportAllToPDF() {
        this.beacon?.action('export-pdf', 'all');
        this.safeSetState({ isExportingPDF: true });
        // Yield to React so the spinner can paint before jsPDF blocks the thread
        await new Promise(resolve => setTimeout(resolve, 16));
        try {
            await this._doExportAllToPDF();
        } finally {
            this.safeSetState({ isExportingPDF: false });
        }
    }

    async _doExportAllToPDF() {
        const doc = new jsPDF();
        const pageWidth = doc.internal.pageSize.getWidth();
        const pageHeight = doc.internal.pageSize.getHeight();
        let yPos = 20;

        // Title
        doc.setFontSize(20);
        doc.setFont('helvetica', 'bold');
        doc.text(this.pdfT('allMeasurementsReport'), pageWidth / 2, yPos, { align: 'center' });
        yPos += 15;

        // Report Date
        doc.setFontSize(10);
        doc.setFont('helvetica', 'normal');
        doc.text(this.pdfField('generated', new Date().toLocaleString(__locale())), pageWidth / 2, yPos, { align: 'center' });
        yPos += 15;

        // Summary Statistics
        const stats = this.getStatistics();
        doc.setFontSize(14);
        doc.setFont('helvetica', 'bold');
        doc.text(this.pdfT('summaryStatistics'), 20, yPos);
        yPos += 10;

        doc.setFontSize(10);
        doc.setFont('helvetica', 'normal');
        doc.text(this.pdfField('totalMeasurements', stats.totalMeasurements), 30, yPos);
        yPos += 6;

        // Build type summary only for active types
        const typeSummary = [];
        if (stats.pointMeasurements > 0) typeSummary.push(this.pdfField('points', stats.pointMeasurements));
        if (stats.distanceMeasurements > 0) typeSummary.push(this.pdfField('distance', stats.distanceMeasurements));
        if (stats.areaMeasurements > 0) typeSummary.push(this.pdfField('area', stats.areaMeasurements));
        if (stats.circleMeasurements > 0) typeSummary.push(this.pdfField('circles', stats.circleMeasurements));

        if (typeSummary.length > 0) {
            doc.text(typeSummary.join(' | '), 30, yPos);
            yPos += 6;
        }

        if (stats.totalSegments > 0) {
            doc.text(this.pdfField('totalSegments', stats.totalSegments), 30, yPos);
            yPos += 6;
        }

        if (stats.totalDistance > 0) {
            doc.text(this.pdfField('totalDistance', this.pdfMeasure(stats.totalDistance, this.state.currentLinearUnit)), 30, yPos);
            yPos += 6;
        }

        if (stats.totalArea > 0) {
            doc.text(this.pdfField('totalArea', this.pdfMeasure(stats.totalArea, this.state.currentAreaUnit)), 30, yPos);
            yPos += 6;
        }

        if (stats.totalPerimeter > 0) {
            doc.text(this.pdfField('totalPerimeter', this.pdfMeasure(stats.totalPerimeter, this.state.currentLinearUnit)), 30, yPos);
            yPos += 6;
        }

        yPos += 9;

        // Individual Measurements
        doc.setFontSize(14);
        doc.setFont('helvetica', 'bold');
        doc.text(this.pdfT('measurements'), 20, yPos);
        yPos += 10;

        for (let idx = 0; idx < this.state.measurements.length; idx++) {
            const measurement = this.state.measurements[idx];

            // Check if we need a new page (with more buffer for larger images)
            if (yPos > 180) {
                doc.addPage();
                yPos = 20;
            }

            // Capture screenshot for this measurement
            const screenshot = await this.captureMeasurementScreenshot(measurement);

            doc.setFontSize(12);
            doc.setFont('helvetica', 'bold');
            doc.setTextColor(measurement.color);
            doc.text(`${idx + 1}. ${measurement.label}`, 20, yPos);
            yPos += 7;

            doc.setTextColor(0, 0, 0);
            doc.setFontSize(9);
            doc.setFont('helvetica', 'normal');

            // Add screenshot full-width below title
            if (screenshot) {
                const imgWidth = pageWidth - 40;
                const imgHeight = (imgWidth * 7) / 12;
                doc.addImage(screenshot, 'PNG', 20, yPos, imgWidth, imgHeight, '', 'FAST');
                yPos += imgHeight + 6;
            }

            doc.text(this.pdfField('date', measurement.timestamp.toLocaleString(__locale())), 25, yPos);
            yPos += 5;
            doc.text(this.pdfField('type', this.pdfTypeName(measurement.type)), 25, yPos);
            yPos += 5;

            if (measurement.type === 'point') {
                doc.text(this.pdfT('pdfLatLonLine', { lat: measurement.coordinates.lat.toFixed(6), lon: measurement.coordinates.lon.toFixed(6) }), 25, yPos);
                yPos += 5;
            } else if (measurement.type === 'distance') {
                doc.text(this.pdfField('distance', this.pdfMeasure(measurement.totalDistance, measurement.linearUnit)), 25, yPos);
                yPos += 5;
                doc.text(this.pdfField('segments', measurement.segments.length), 25, yPos);
                yPos += 5;
            } else if (measurement.type === 'area') {
                doc.text(this.pdfField('area', this.pdfMeasure(measurement.totalArea, measurement.areaUnit)), 25, yPos);
                yPos += 5;
                doc.text(this.pdfField('perimeter', this.pdfMeasure(measurement.perimeter, measurement.linearUnit)), 25, yPos);
                yPos += 5;
                doc.text(this.pdfField('edges', measurement.segments.length), 25, yPos);
                yPos += 5;
            } else if (measurement.type === 'circle') {
                doc.text(this.pdfField('radius', this.pdfMeasure(measurement.radius, measurement.linearUnit)), 25, yPos);
                yPos += 5;
                doc.text(this.pdfField('area', this.pdfMeasure(measurement.totalArea, measurement.areaUnit)), 25, yPos);
                yPos += 5;
            } else if (measurement.type === 'triangle') {
                doc.text(this.pdfField('sideLength', this.pdfMeasure(measurement.sideLength, measurement.linearUnit)), 25, yPos);
                yPos += 5;
                doc.text(this.pdfField('area', this.pdfMeasure(measurement.totalArea, measurement.areaUnit)), 25, yPos);
                yPos += 5;
                doc.text(this.pdfField('perimeter', this.pdfMeasure(measurement.perimeter, measurement.linearUnit)), 25, yPos);
                yPos += 5;

            }
            yPos += 12;
        }

        // Footer
        const pageCount = doc.internal.pages.length - 1;
        for (let i = 1; i <= pageCount; i++) {
            doc.setPage(i);
            doc.setFontSize(8);
            doc.setTextColor(128);
            doc.text(this.pdfT('pdfFooterToolPage', { page: i, pages: pageCount }), pageWidth / 2, pageHeight - 5, { align: 'center' });
        }

        // Save
        const config = this.props.config || {};
        const includeTimestamp = config.includeTimestampInExport !== false;
        const timestamp = includeTimestamp ? `_${new Date().toISOString().split('T')[0]}` : '';
        doc.save(`all_measurements${timestamp}.pdf`);
    }

    getStatistics() {
        // Cache key is the measurements array reference + units. We reset
        // _statsCache to null whenever we add/delete/recolor/relabel/convert
        // (search call sites of `this._statsCache = null`).
        const token = this.state.measurements;
        if (this._statsCache && this._statsCache.token === token) {
            return this._statsCache.value;
        }
        const measurements = this.state.measurements;
        let pointCount = 0, distanceCount = 0, areaCount = 0, circleCount = 0, triangleCount = 0;
        let totalDistance = 0, totalArea = 0, totalPerimeter = 0, totalSegments = 0;
        for (const m of measurements) {
            switch (m.type) {
                case 'point': pointCount++; break;
                case 'distance':
                    distanceCount++;
                    totalDistance += (m.totalDistance || 0);
                    break;
                case 'area':
                    areaCount++;
                    totalArea += (m.totalArea || 0);
                    totalPerimeter += (m.perimeter || 0);
                    break;
                case 'circle':
                    circleCount++;
                    totalArea += (m.totalArea || 0);
                    totalPerimeter += (m.perimeter || 0);
                    break;
                case 'triangle':
                    triangleCount++;
                    totalArea += (m.totalArea || 0);
                    totalPerimeter += (m.perimeter || 0);
                    break;
            }
            totalSegments += (m.segments?.length || 0);
        }
        const areaTotalCount = areaCount + circleCount + triangleCount;
        const value = {
            totalMeasurements: measurements.length,
            pointMeasurements: pointCount,
            distanceMeasurements: distanceCount,
            areaMeasurements: areaCount,
            circleMeasurements: circleCount,
            triangleMeasurements: triangleCount,
            totalDistance,
            totalArea,
            totalPerimeter,
            avgDistance: distanceCount > 0 ? totalDistance / distanceCount : 0,
            avgArea: areaTotalCount > 0 ? totalArea / areaTotalCount : 0,
            totalSegments
        };
        this._statsCache = { token, value };
        return value;
    }

    toggleExportAllDropdown() {
        this.setState({ exportAllDropdownOpen: !this.state.exportAllDropdownOpen });
    }

    toggleExportDropdown(measurementId: string) {
        this.setState(prevState => ({
            exportDropdownOpen: {
                ...prevState.exportDropdownOpen,
                [measurementId]: !prevState.exportDropdownOpen[measurementId]
            },
            overflowDropdownOpen: {}
        }));
    }

    toggleOverflowDropdown(measurementId: string) {
        this.setState(prevState => ({
            overflowDropdownOpen: {
                ...prevState.overflowDropdownOpen,
                [measurementId]: !prevState.overflowDropdownOpen[measurementId]
            },
            exportDropdownOpen: {}
        }));
    }

    closeAllDropdowns() {
        this.setState({
            exportAllDropdownOpen: false,
            exportDropdownOpen: {},
            overflowDropdownOpen: {}
        });
    }

    /**
     * Renders the full-pane detail view for a single measurement.
     * Replaces the list when state.detailViewMeasurementId is set.
     * Layout: sticky header with back + title row + actions, then scrollable body
     * with info grid and segments list.
     */
    /**
     * The blue banner that names the active tool, with its hint, live readout and the button that
     * ends it. Drawing tools show it at the top by the tool buttons; vertex editing shows it just
     * above the measurements, next to the measurement being edited.
     */
    renderDrawModeBanner(currentTool: string, config: any) {
        return (
                        <div
                            className="draw-mode-banner"
                            role="status"
                            aria-live="polite"
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '8px',
                                padding: '7px 10px',
                                fontSize: '12px',
                                fontWeight: 500,
                                color: '#1e40af',
                                backgroundColor: '#eff6ff',
                                border: '1px solid #bfdbfe',
                                borderRadius: '6px',
                                margin: '0 0 4px 0',
                                flexShrink: 0
                            }}
                        >
                            <span
                                aria-hidden="true"
                                style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    width: '20px',
                                    height: '20px',
                                    borderRadius: '50%',
                                    backgroundColor: '#3b82f6',
                                    color: '#ffffff',
                                    flexShrink: 0,
                                    animation: 'draw-mode-pulse 2s ease-in-out infinite'
                                }}
                            >
                                <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" width="12" height="12">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                                </svg>
                            </span>
                            <div style={{ flex: 1, minWidth: 0, lineHeight: 1.3 }}>
                                <div style={{ fontWeight: 600, color: '#1e3a8a' }}>
                                    {this.t('drawingCurrentTool', { currentTool: String(this.getToolLabel(currentTool)) })}
                                </div>
                                <div style={{ fontSize: '11px', color: '#3b82f6', opacity: 0.9 }}>
                                    {this.getToolHint(currentTool)}
                                </div>
                                {config.showLiveMeasurement !== false && this.state.liveMeasurement && (
                                    <div className="live-readout" aria-live="polite">
                                        {this.state.liveMeasurement.value}
                                    </div>
                                )}
                            </div>
                            <button
                                type="button"
                                onClick={() => this.activateTool(currentTool as any)}
                                title={currentTool === 'edit' ? this.t('stopEditingEsc') : this.t('cancelDrawingEsc')}
                                aria-label={currentTool === 'edit' ? this.t('stopEditing') : this.t('cancelDrawing')}
                                style={{
                                    background: 'transparent',
                                    border: '1px solid #93c5fd',
                                    color: '#1e40af',
                                    padding: '3px 8px',
                                    borderRadius: '4px',
                                    cursor: 'pointer',
                                    fontSize: '11px',
                                    fontWeight: 600,
                                    flexShrink: 0
                                }}
                            >
                                {currentTool === 'edit' ? this.t('doneEditing') : this.t('esc')}
                            </button>
                        </div>
        );
    }

    renderDetailView(m: MeasurementRecord, config: any) {
        const isRenaming = this.state.renamingMeasurementId === m.id;
        const canEditVertices = (config.enableVertexEditTool !== false) && m.type !== 'point' && m.type !== 'circle';
        const sr = m.coordinates?.spatialReference;
        const srLabel = sr ? this.getSpatialReferenceLabel(sr) : __t("input");
        const fmtCoord = this.formatCoordinate.bind(this);

        return (
            <div className="detail-view" key={`detail-${m.id}`}>
                <div className="detail-view-header">
                    <button
                        type="button"
                        className="detail-back-button"
                        onClick={() => this.exitDetailView()}
                        aria-label={this.t('backToMeasurementsList')}
                    >
                        <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M15 19l-7-7 7-7" />
                        </svg>
                        <span>{this.t('back')}</span>
                    </button>
                    <div className="detail-view-title-row">
                        <button
                            type="button"
                            className="card-color-swatch"
                            style={{ backgroundColor: m.color }}
                            onClick={(e) => {
                                e.stopPropagation();
                                this.setState(prev => ({ colorPickerForId: prev.colorPickerForId === m.id ? null : m.id }));
                            }}
                            title={this.t('changeColor')}
                            aria-label={this.t('changeColorForLabel', { label: String(m.label) })}
                        />
                        <span className="detail-view-type-icon" aria-hidden="true">
                            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" width="14" height="14">
                                {m.type === 'point' && <>
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                                </>}
                                {m.type === 'distance' && <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />}
                                {m.type === 'area' && <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 5a1 1 0 011-1h4a1 1 0 011 1v7a1 1 0 001 1h4a1 1 0 001-1V5a1 1 0 011-1h4a1 1 0 011 1v14a1 1 0 01-1 1H5a1 1 0 01-1-1V5z" />}
                                {m.type === 'circle' && <circle cx="12" cy="12" r="9" strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} />}
                                {m.type === 'triangle' && <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4L3 20h18L12 4z" />}
                            </svg>
                        </span>
                        {isRenaming ? (
                            <input
                                type="text"
                                className="measurement-name-input detail-view-name-input"
                                autoFocus
                                value={this.state.renamingValue}
                                onChange={(e) => this.setState({ renamingValue: e.target.value })}
                                onBlur={() => this.renameMeasurement(m.id, this.state.renamingValue)}
                                onKeyDown={(e) => {
                                    e.stopPropagation();
                                    if (e.key === 'Enter') { e.preventDefault(); this.renameMeasurement(m.id, this.state.renamingValue); }
                                    else if (e.key === 'Escape') { e.preventDefault(); this.setState({ renamingMeasurementId: null, renamingValue: '' }); }
                                }}
                                aria-label={this.t('editMeasurementName')}
                                maxLength={80}
                            />
                        ) : (
                            <h3
                                className="detail-view-title"
                                onDoubleClick={() => this.setState({ renamingMeasurementId: m.id, renamingValue: m.label })}
                                title={this.t('doubleClickToRename')}
                            >
                                {m.label}
                            </h3>
                        )}
                        {this.state.colorPickerForId === m.id && (
                            <div className="color-picker-popover" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={this.t('chooseColor')}>
                                {this.colorPalette.map((c) => (
                                    <button
                                        key={c}
                                        type="button"
                                        className={`color-swatch ${m.color === c ? 'is-selected' : ''}`}
                                        aria-label={this.t('colorC', { c: String(c) })}
                                        aria-pressed={m.color === c}
                                        style={{ backgroundColor: c }}
                                        onClick={() => this.setMeasurementColor(m.id, c)}
                                    />
                                ))}
                            </div>
                        )}
                    </div>
                </div>

                <div className="detail-view-actions">
                    <button
                        type="button"
                        className="detail-action-button"
                        onClick={() => this.zoomToMeasurement(m)}
                        title={this.t('zoomToMeasurementOnMap')}
                    >
                        <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM10 7v3m0 0v3m0-3h3m-3 0H7" />
                        </svg>
                        {this.t('zoomTo')}
                    </button>
                    <DropdownMenu>
                        <div style={{ position: 'relative', display: 'inline-block', zIndex: this.state.exportDropdownOpen[m.id] ? 9998 : 1 }}>
                            <DropdownMenuTrigger
                                id={`detail-export-${m.id}`}
                                ref={(el) => { this.exportTriggerRefs.set(m.id, el); }}
                                className="detail-action-button"
                                isOpen={this.state.exportDropdownOpen[m.id]}
                                onClick={(e) => { e.stopPropagation(); this.toggleExportDropdown(m.id); }}
                                title={this.t('export')}
                            >
                                <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                                </svg>
                                {this.t('export')}
                                <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" width="10" height="10" style={{ opacity: 0.6 }} aria-hidden="true">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                                </svg>
                            </DropdownMenuTrigger>
                            {this.state.exportDropdownOpen[m.id] && (
                                <DropdownMenuContent triggerRef={this.exportTriggerRefs.get(m.id) || undefined} aria-labelledby={`detail-export-${m.id}`}>
                                    <DropdownMenuItem onClick={() => { this.exportMeasurementToCSV(m); this.closeAllDropdowns(); }}>
                                        <svg className="menu-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 17v-2a4 4 0 014-4h4M3 3h7l4 4h7v2M3 3v18h18V9" /></svg>
                                        {this.t('csv')}
                                    </DropdownMenuItem>
                                    <DropdownMenuItem onClick={() => { this.closeAllDropdowns(); this.setState({ showPDFExportDialog: true, pendingPDFExport: { kind: 'one', measurement: m } }); }}>
                                        <svg className="menu-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
                                        {this.t('pdf')}
                                    </DropdownMenuItem>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem onClick={() => { this.exportMeasurementToJSON(m); this.closeAllDropdowns(); }}>
                                        <svg className="menu-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" /></svg>
                                        {this.t('json')}
                                    </DropdownMenuItem>
                                    <DropdownMenuItem onClick={() => { this.exportMeasurementToGeoJSON(m); this.closeAllDropdowns(); }}>
                                        <svg className="menu-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" /></svg>
                                        {this.t('geoJSON')}
                                    </DropdownMenuItem>
                                </DropdownMenuContent>
                            )}
                        </div>
                    </DropdownMenu>
                    <DropdownMenu>
                        <div style={{ position: 'relative', display: 'inline-block', zIndex: this.state.overflowDropdownOpen[m.id] ? 9998 : 1 }}>
                            <DropdownMenuTrigger
                                id={`detail-overflow-${m.id}`}
                                ref={(el) => { this.overflowTriggerRefs.set(m.id, el); }}
                                className="detail-action-button detail-action-button-icon"
                                isOpen={this.state.overflowDropdownOpen[m.id]}
                                onClick={(e) => { e.stopPropagation(); this.toggleOverflowDropdown(m.id); }}
                                title={this.t('moreActions')}
                                aria-label={this.t('moreActions')}
                            >
                                <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M12 5v.01M12 12v.01M12 19v.01" />
                                </svg>
                            </DropdownMenuTrigger>
                            {this.state.overflowDropdownOpen[m.id] && (
                                <DropdownMenuContent triggerRef={this.overflowTriggerRefs.get(m.id) || undefined} aria-labelledby={`detail-overflow-${m.id}`}>
                                    <DropdownMenuItem onClick={() => { this.closeAllDropdowns(); this.setState({ renamingMeasurementId: m.id, renamingValue: m.label }); }}>
                                        <svg className="menu-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg>
                                        {this.t('rename')}
                                    </DropdownMenuItem>
                                    <DropdownMenuItem onClick={() => { this.duplicateMeasurement(m.id); this.closeAllDropdowns(); }}>
                                        <svg className="menu-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" /></svg>
                                        {this.t('duplicate')}
                                    </DropdownMenuItem>
                                    {canEditVertices && (
                                        <DropdownMenuItem onClick={() => { this.editMeasurementVertices(m.id); this.closeAllDropdowns(); }}>
                                            <svg className="menu-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.121 4.121a3 3 0 114.243 4.243L7.5 19.243l-4.243 1.06 1.06-4.242L14.121 4.121z" /></svg>
                                            {this.state.editingMeasurementId === m.id ? this.t('stopEditing') : this.t('editVertices')}
                                        </DropdownMenuItem>
                                    )}
                                    {this.canSendToNearMe() && (
                                        <DropdownMenuItem onClick={() => { this.closeAllDropdowns(); this.sendMeasurementToNearMe(m.id); }}>
                                            <svg className="menu-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a2 2 0 01-2.828 0l-4.243-4.243a8 8 0 1111.314 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
                                            {this.t('setAsNearMeLocation')}
                                        </DropdownMenuItem>
                                    )}
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem onClick={() => { this.deleteMeasurement(m.id); this.closeAllDropdowns(); }}>
                                        <svg className="menu-icon" fill="none" stroke="#dc2626" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                                        <span style={{ color: '#dc2626' }}>{this.t('delete')}</span>
                                    </DropdownMenuItem>
                                </DropdownMenuContent>
                            )}
                        </div>
                    </DropdownMenu>
                </div>

                <div className="detail-view-body">
                    {/* Primary stats card — large readable values, each copyable */}
                    {(() => {
                        // Local helper: renders one stat card with a copy-to-clipboard button.
                        // key must be unique within this measurement's stats.
                        const stat = (key: string, label: React.ReactNode, valueNode: React.ReactNode, copyText: string, extraClass = '') => (
                            <div className={`detail-stat ${extraClass}`} key={key}>
                                <div className="detail-stat-label">{label}</div>
                                <div className={`detail-stat-value ${extraClass.includes('mono') ? 'mono' : ''}`}>{valueNode}</div>
                                <button
                                    type="button"
                                    className={`stat-copy-button ${this.state.copiedStatKey === key ? 'is-copied' : ''}`}
                                    onClick={() => this.copyStatToClipboard(key, copyText)}
                                    title={this.state.copiedStatKey === key ? this.t('copied') : this.t('copyValue')}
                                    aria-label={this.t('copyLabelToClipboard', { label: String(typeof label === 'string' ? label : 'value') })}
                                >
                                    {this.state.copiedStatKey === key ? (
                                        <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" width="12" height="12" aria-hidden="true">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                                        </svg>
                                    ) : (
                                        <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" width="12" height="12" aria-hidden="true">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                                        </svg>
                                    )}
                                </button>
                            </div>
                        );
                        const cards: React.ReactNode[] = [];
                        if (m.type === 'point' && m.coordinates) {
                            const c = fmtCoord(m.coordinates.lat, m.coordinates.lon, this.state.coordinateFormat);
                            cards.push(
                                stat(this.t('idLat', { id: String(m.id) }), this.t('latitude'), c.lat, String(c.lat), 'mono'),
                                stat(this.t('idLon', { id: String(m.id) }), this.t('longitude'), c.lon, String(c.lon), 'mono'),
                                stat(`${m.id}-x`, <>X · {srLabel}</>, m.coordinates.x.toFixed(2), m.coordinates.x.toFixed(2), 'mono'),
                                stat(`${m.id}-y`, <>Y · {srLabel}</>, m.coordinates.y.toFixed(2), m.coordinates.y.toFixed(2), 'mono')
                            );
                        }
                        if (m.type === 'distance' && config.showTotalDistance !== false) {
                            cards.push(
                                stat(this.t('idDist', { id: String(m.id) }), this.t('totalDistance'),
                                    <>{this.measureParts(m.totalDistance, m.linearUnit).num} <span className="detail-stat-unit">{this.measureParts(m.totalDistance, m.linearUnit).unit}</span></>,
                                    `${this.formatMeasure(m.totalDistance, m.linearUnit)}`,
                                    'detail-stat-primary')
                            );
                        }
                        if (m.type === 'area') {
                            cards.push(
                                stat(this.t('idArea', { id: String(m.id) }), this.t('area'),
                                    <>{this.measureParts(m.totalArea, m.areaUnit).num} <span className="detail-stat-unit">{this.measureParts(m.totalArea, m.areaUnit).unit}</span></>,
                                    `${this.formatMeasure(m.totalArea, m.areaUnit)}`,
                                    'detail-stat-primary'),
                                stat(this.t('idPerim', { id: String(m.id) }), this.t('perimeter'),
                                    <>{this.measureParts(m.perimeter, m.linearUnit).num} <span className="detail-stat-unit">{this.measureParts(m.perimeter, m.linearUnit).unit}</span></>,
                                    `${this.formatMeasure(m.perimeter, m.linearUnit)}`)
                            );
                        }
                        if (m.type === 'circle' && m.coordinates) {
                            const c = fmtCoord(m.coordinates.lat, m.coordinates.lon, this.state.coordinateFormat);
                            cards.push(
                                stat(this.t('idArea', { id: String(m.id) }), this.t('area'),
                                    <>{this.measureParts(m.totalArea, m.areaUnit).num} <span className="detail-stat-unit">{this.measureParts(m.totalArea, m.areaUnit).unit}</span></>,
                                    `${this.formatMeasure(m.totalArea, m.areaUnit)}`,
                                    'detail-stat-primary'),
                                stat(this.t('idRadius', { id: String(m.id) }), this.t('radius'),
                                    <>{this.measureParts(m.radius, m.linearUnit).num} <span className="detail-stat-unit">{this.measureParts(m.radius, m.linearUnit).unit}</span></>,
                                    `${this.formatMeasure(m.radius, m.linearUnit)}`),
                                stat(this.t('idCirc', { id: String(m.id) }), this.t('circumference'),
                                    <>{this.measureParts(m.perimeter, m.linearUnit).num} <span className="detail-stat-unit">{this.measureParts(m.perimeter, m.linearUnit).unit}</span></>,
                                    `${this.formatMeasure(m.perimeter, m.linearUnit)}`),
                                stat(this.t('idCenter', { id: String(m.id) }), <>{this.t('centerSrLabel', { srLabel: String(srLabel) })}</>,
                                    <>{c.lat}, {c.lon}</>,
                                    `${c.lat}, ${c.lon}`,
                                    this.t('monoDetailStatValueSm'))
                            );
                        }
                        if (m.type === 'triangle') {
                            cards.push(
                                stat(this.t('idArea', { id: String(m.id) }), this.t('area'),
                                    <>{this.measureParts(m.totalArea, m.areaUnit).num} <span className="detail-stat-unit">{this.measureParts(m.totalArea, m.areaUnit).unit}</span></>,
                                    `${this.formatMeasure(m.totalArea, m.areaUnit)}`,
                                    'detail-stat-primary'),
                                stat(this.t('idSide', { id: String(m.id) }), this.t('sideLength'),
                                    <>{this.measureParts(m.sideLength, m.linearUnit).num} <span className="detail-stat-unit">{this.measureParts(m.sideLength, m.linearUnit).unit}</span></>,
                                    `${this.formatMeasure(m.sideLength, m.linearUnit)}`),
                                stat(this.t('idPerim', { id: String(m.id) }), this.t('perimeter'),
                                    <>{this.measureParts(m.perimeter, m.linearUnit).num} <span className="detail-stat-unit">{this.measureParts(m.perimeter, m.linearUnit).unit}</span></>,
                                    `${this.formatMeasure(m.perimeter, m.linearUnit)}`)
                            );
                        }
                        return <div className="detail-stats">{cards}</div>;
                    })()}

                    {/* Terrain figures (Terrain setting, off by default) */}
                    {this.renderTerrain(m)}

                    {/* Segments list */}
                    {m.segments && m.segments.length > 0 && (
                        <div className="detail-segments">
                            <div className="detail-segments-header">
                                <span>{m.type === 'distance' ? this.t('segments') : this.t('perimeterEdges')}</span>
                                <span className="segments-count">{m.segments.length}</span>
                            </div>
                            <div className="segments-list">
                                {m.segments.map((segment, index) => {
                                    const highlightOn = config.enableSegmentHighlight !== false;
                                    const isPinned = this.state.pinnedSegmentKey === `${m.id}|${index}`;
                                    return (
                                    <details
                                        key={segment.id}
                                        className={`segment-row${isPinned ? ' segment-row-pinned' : ''}`}
                                        onMouseEnter={highlightOn ? () => this.showSegmentHighlight(m.id, index) : undefined}
                                        onMouseLeave={highlightOn ? () => this.clearSegmentHighlight() : undefined}
                                    >
                                        <summary
                                            className="segment-row-summary"
                                            title={highlightOn ? this.t('showThisSegmentOnTheMap') : undefined}
                                            onFocus={highlightOn ? () => this.showSegmentHighlight(m.id, index) : undefined}
                                            onBlur={highlightOn ? () => this.clearSegmentHighlight() : undefined}
                                            onClick={highlightOn ? () => this.toggleSegmentPin(m.id, index) : undefined}
                                        >
                                            <span className="segment-number">{index + 1}</span>
                                            <span className="segment-row-label">{segment.label}</span>
                                            <span className="segment-row-value">
                                                {this.measureParts(segment.distance, m.linearUnit).num} <span className="segment-row-unit">{this.measureParts(segment.distance, m.linearUnit).unit}</span>
                                            </span>
                                            {this.canDeleteSegment(m) && (
                                                <button
                                                    type="button"
                                                    className="segment-row-delete"
                                                    aria-label={this.t('deleteLabel', { label: String(segment.label) })}
                                                    title={this.t('deleteLabel', { label: String(segment.label) })}
                                                    onClick={(e) => {
                                                        // Inside <summary>: stop the row from also expanding.
                                                        e.preventDefault();
                                                        e.stopPropagation();
                                                        this.deleteSegment(m.id, index);
                                                    }}
                                                >
                                                    <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                                    </svg>
                                                </button>
                                            )}
                                        </summary>
                                        <div className="segment-coords">
                                            <span className="segment-coord-pt">{this.formatSegmentCoords(segment.startPoint)}</span>
                                            <span className="segment-coord-arrow" aria-hidden="true">→</span>
                                            <span className="segment-coord-pt">{this.formatSegmentCoords(segment.endPoint)}</span>
                                        </div>
                                    </details>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </div>
            </div>
        );
    }

    render() {
    __setIntl((this.props as any).intl)
        const config = this.props.config || {};
        const { moduleLoadError, modulesLoaded, measurements, currentTool, showStatistics, showDisplayOptions, showUnits } = this.state;

        if (moduleLoadError) {
            return (
                <div className="enhanced-measurement-widget jimu-widget">
                    <div className="widget-content" style={{
                        height: '100%',
                        display: 'flex',
                        flexDirection: 'column',
                        overflow: 'hidden'
                    }}>
                        <div className="jimu-alert jimu-alert-error">
                            {moduleLoadError}
                        </div>
                    </div>
                </div>
            );
        }

        if (!modulesLoaded) {
            return (
                <div className="enhanced-measurement-widget jimu-widget">
                    <div style={{ padding: '20px', textAlign: 'center' }}>
                        <div className="loading-spinner" style={{ margin: '0 auto' }}></div>
                        <p>{this.t('loadingMeasurementTools')}</p>
                    </div>
                </div>
            );
        }

        const stats = this.getStatistics();

        return (
            <div
                className="enhanced-measurement-widget jimu-widget"
                data-em-theme={config.theme === 'dark' ? 'dark' : (config.theme === 'auto' ? 'auto' : 'light')}
                ref={(el) => {
                    this.widgetContainerRef = el;

                    // Set up ResizeObserver when ref is set
                    if (el && !this.resizeObserver && typeof ResizeObserver !== 'undefined') {
                        this.resizeObserver = new ResizeObserver((entries) => {
                            for (const entry of entries) {
                                const width = entry.contentRect.width;
                                if (width <= 400) {
                                    entry.target.classList.add('narrow-widget');
                                } else {
                                    entry.target.classList.remove('narrow-widget');
                                }
                                // Medium width for toggle options wrapping
                                if (width <= 600) {
                                    entry.target.classList.add('medium-widget');
                                } else {
                                    entry.target.classList.remove('medium-widget');
                                }
                            }
                        });
                        this.resizeObserver.observe(el);
                    }
                }}
            >
                <style>
                    {`
                    /* Enable container queries on the ROOT widget element */
                    .enhanced-measurement-widget {
                        container-type: inline-size;
                        container-name: measurement-widget;
                    }
                    
                    /* Hide icons if showIconsOnButtons is false */
                    ${config.showIconsOnButtons === false ? `
                    .enhanced-measurement-widget .tool-button svg {
                        display: none !important;
                    }
                    ` : ''}
                    
                    /* Base button-text styles */
                    .enhanced-measurement-widget .tool-button .button-text {
                        display: inline;
                        white-space: nowrap;
                        margin-left: 4px;
                    }
                    
                    /* Button base styles */
                    .enhanced-measurement-widget .tool-button {
                        white-space: nowrap;
                        display: flex !important;
                        align-items: center !important;
                        gap: 4px;
                    }
                    
                    /* At medium-narrow widths (401-550px), allow text wrapping and stack icon above text */
                    @container measurement-widget (min-width: 401px) and (max-width: 550px) {
                        .enhanced-measurement-widget .tool-button {
                            flex-direction: column !important;
                            padding: 8px 4px !important;
                            gap: 4px !important;
                            justify-content: center !important;
                        }
                        .enhanced-measurement-widget .tool-button .button-text {
                            margin-left: 0 !important;
                            white-space: normal !important;
                            word-wrap: break-word !important;
                            text-align: center !important;
                            line-height: 1.2 !important;
                            font-size: 11px !important;
                            max-width: 100% !important;
                        }
                        .enhanced-measurement-widget .tool-button svg {
                            margin: 0 !important;
                        }
                    }
                    
                    /* Fallback for browsers without container query support */
                    @media (min-width: 401px) and (max-width: 550px) {
                        .enhanced-measurement-widget .tool-button {
                            flex-direction: column !important;
                            padding: 8px 4px !important;
                            gap: 4px !important;
                            justify-content: center !important;
                        }
                        .enhanced-measurement-widget .tool-button .button-text {
                            margin-left: 0 !important;
                            white-space: normal !important;
                            word-wrap: break-word !important;
                            text-align: center !important;
                            line-height: 1.2 !important;
                            font-size: 11px !important;
                            max-width: 100% !important;
                        }
                        .enhanced-measurement-widget .tool-button svg {
                            margin: 0 !important;
                        }
                    }
                    
                    /* Hide button text on narrow containers (400px or less) - unless alwaysShowButtonText is true */
                    ${config.alwaysShowButtonText !== true ? `
                    @container measurement-widget (max-width: 400px) {
                        .enhanced-measurement-widget .tool-button .button-text {
                            display: none !important;
                        }
                        .enhanced-measurement-widget .tool-button {
                            padding: 8px !important;
                            min-width: 40px !important;
                            justify-content: center !important;
                        }
                        .enhanced-measurement-widget .tool-button svg {
                            margin: 0 !important;
                        }
                    }
                    
                    @container measurement-widget (min-width: 401px) {
                        .enhanced-measurement-widget .tool-button .button-text {
                            display: inline !important;
                        }
                    }
                    
                    /* Fallback for browsers without container query support */
                    @media (max-width: 400px) {
                        .enhanced-measurement-widget .tool-button .button-text {
                            display: none !important;
                        }
                        .enhanced-measurement-widget .tool-button {
                            padding: 8px !important;
                            min-width: 40px !important;
                            justify-content: center !important;
                        }
                        .enhanced-measurement-widget .tool-button svg {
                            margin: 0 !important;
                        }
                    }
                    
                    @media (min-width: 401px) {
                        .enhanced-measurement-widget .tool-button .button-text {
                            display: inline !important;
                        }
                    }
                    ` : '/* Button text always visible - responsive hiding disabled */'}
                    
                    /* Additional breakpoint for very narrow sidebars */
                    @container measurement-widget (max-width: 400px) {
                        .button-group {
                            grid-template-columns: repeat(4, 1fr) !important;
                            gap: 4px !important;
                        }
                    }
                    
                    @media (max-width: 400px) {
                        .enhanced-measurement-widget .button-group {
                            grid-template-columns: repeat(4, 1fr) !important;
                            gap: 4px !important;
                        }
                    }
                    `}
                </style>
                <JimuMapViewComponent
                    useMapWidgetId={this.props.useMapWidgetIds?.[0]}
                    onActiveViewChange={this.onActiveViewChange}
                />

                <div className="widget-content">
                    {/* Header row: optional title on the left, Help button always at the top right (shared help pattern). */}
                    <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        padding: config.showWidgetTitle !== false ? '8px 4px' : '2px 4px',
                        fontSize: '14px',
                        fontWeight: '600',
                        color: '#1e293b',
                        borderBottom: config.showWidgetTitle !== false ? '1px solid #e2e8f0' : 'none',
                        marginBottom: '4px',
                        flexShrink: 0
                    }}>
                        {config.showWidgetTitle !== false && (
                            <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {config.widgetTitle || this.t('measurementTools')}
                            </span>
                        )}
                        {config.showWidgetTitle === false && <span style={{ flex: 1 }} />}
                        {this.props.config?.showHelp !== false && (
                            <Button size="sm" type="tertiary" icon onClick={this.openHelp} title={this.t('helpTitle')} aria-label={this.t('helpTitle')} style={{ flexShrink: 0 }}>
                                <CalciteIcon icon="question" scale="s" />
                            </Button>
                        )}
                    </div>

                    {/* A measurement's detail view gets the whole pane: the tools, units and statistics step aside until Back. */}
                    {!(this.state.detailViewMeasurementId && !currentTool && measurements.some(m => m.id === this.state.detailViewMeasurementId)) && (<>
                    {this.props.config?.showHelp !== false && this.state.showFirstRunHint && (
                        <FirstRunHint
                            title={this.t('firstRunTitle')}
                            body={this.t('firstRunBody')}
                            linkLabel={this.t('firstRunHelpLink')}
                            dismissLabel={this.t('firstRunDismiss')}
                            onOpenHelp={this.openHelp}
                            onDismiss={this.dismissFirstRunHint}
                        />
                    )}

                    {config.showHintMessage !== false && !this.state.showFirstRunHint && measurements.length === 0 && !currentTool && (
                        <div style={{
                            padding: '6px 10px',
                            fontSize: '12px',
                            color: '#64748b',
                            backgroundColor: '#f8fafc',
                            borderRadius: '6px',
                            margin: '0 0 4px 0',
                            border: '1px solid #e2e8f0',
                            flexShrink: 0
                        }}>
                            {this.t('selectAMeasurementToolToBegin')}
                        </div>
                    )}

                    {/* Drawing tools show the banner here, next to the tool buttons. Vertex editing shows it just above the measurements instead. */}
                    {currentTool && currentTool !== 'edit' && this.renderDrawModeBanner(currentTool, config)}

                    <div className="control-section" style={{
                        flexShrink: 0
                    }}>
                        <div className="button-group" style={{
                            display: 'grid',
                            gridTemplateColumns:
                                config.buttonLayout === '2-column' ? 'repeat(2, 1fr)' :
                                    config.buttonLayout === '3-column' ? 'repeat(3, 1fr)' :
                                        config.buttonLayout === 'vertical' ? '1fr' :
                                            'repeat(4, 1fr)', // default 4-column
                            gap: config.compactMode === true ? '4px' : '8px',
                            width: '100%'
                        }}>
                            {(config.enablePointTool !== false) && (
                                <button
                                    className={`tool-button ${currentTool === 'point' ? 'active' : ''}`}
                                    onClick={() => this.activateTool('point')}
                                    title={this.t('measureByPoint')}
                                    aria-label={config.pointButtonText || this.t('point')}
                                    aria-pressed={currentTool === 'point'}
                                    style={{ minWidth: 0, flex: 1 }}
                                >
                                    <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                                    </svg>
                                    <span className="button-text">{config.pointButtonText || this.t('point')}</span>
                                </button>
                            )}

                            {(config.enableDistanceTool !== false) && (
                                <button
                                    className={`tool-button ${currentTool === 'distance' ? 'active' : ''}`}
                                    onClick={() => this.activateTool('distance')}
                                    title={this.t('measureByLine')}
                                    aria-label={config.lineButtonText || this.t('line')}
                                    aria-pressed={currentTool === 'distance'}
                                    style={{ minWidth: 0, flex: 1 }}
                                >
                                    <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
                                    </svg>
                                    <span className="button-text">{config.lineButtonText || this.t('line')}</span>
                                </button>
                            )}

                            {(config.enableFreehandPolylineTool !== false) && (
                                <button
                                    className={`tool-button ${currentTool === 'freehand-polyline' ? 'active' : ''}`}
                                    onClick={() => this.activateTool('freehand-polyline')}
                                    title={this.t('measureByFreehandLine')}
                                    aria-label={config.freehandLineButtonText || this.t('freehandLine')}
                                    aria-pressed={currentTool === 'freehand-polyline'}
                                    style={{ minWidth: 0, flex: 1 }}
                                >
                                    <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.657-1.657a2 2 0 012.828 0l2.829 2.829a2 2 0 010 2.828l-8.486 8.485M7 17h.01" />
                                    </svg>
                                    <span className="button-text">{config.freehandLineButtonText || this.t('freehandLine')}</span>
                                </button>
                            )}

                            {(config.enableRectangleTool !== false) && (
                                <button
                                    className={`tool-button ${currentTool === 'rectangle' ? 'active' : ''}`}
                                    onClick={() => this.activateTool('rectangle')}
                                    title={this.t('measureByRectangle')}
                                    aria-label={config.rectangleButtonText || this.t('rectangle')}
                                    aria-pressed={currentTool === 'rectangle'}
                                    style={{ minWidth: 0, flex: 1 }}
                                >
                                    <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
                                        <rect x="3" y="3" width="18" height="18" rx="2" ry="2" strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} />
                                    </svg>
                                    <span className="button-text">{config.rectangleButtonText || this.t('rectangle')}</span>
                                </button>
                            )}

                            {(config.enableAreaTool !== false) && (
                                <button
                                    className={`tool-button ${currentTool === 'area' ? 'active' : ''}`}
                                    onClick={() => this.activateTool('area')}
                                    title={this.t('measureByArea')}
                                    aria-label={config.areaButtonText || this.t('area')}
                                    aria-pressed={currentTool === 'area'}
                                    style={{ minWidth: 0, flex: 1 }}
                                >
                                    <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 5a1 1 0 011-1h4a1 1 0 011 1v7a1 1 0 001 1h4a1 1 0 001-1V5a1 1 0 011-1h4a1 1 0 011 1v14a1 1 0 01-1 1H5a1 1 0 01-1-1V5z" />
                                    </svg>
                                    <span className="button-text">{config.areaButtonText || this.t('area')}</span>
                                </button>
                            )}

                            {(config.enableFreehandPolygonTool !== false) && (
                                <button
                                    className={`tool-button ${currentTool === 'freehand-polygon' ? 'active' : ''}`}
                                    onClick={() => this.activateTool('freehand-polygon')}
                                    title={this.t('measureByFreehandArea')}
                                    aria-label={config.freehandAreaButtonText || this.t('freehandArea')}
                                    aria-pressed={currentTool === 'freehand-polygon'}
                                    style={{ minWidth: 0, flex: 1 }}
                                >
                                    <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                                    </svg>
                                    <span className="button-text">{config.freehandAreaButtonText || this.t('freehandArea')}</span>
                                </button>
                            )}

                            {(config.enableCircleTool !== false) && (
                                <button
                                    className={`tool-button ${currentTool === 'circle' ? 'active' : ''}`}
                                    onClick={() => this.activateTool('circle')}
                                    title={this.t('measureByCircle')}
                                    aria-label={config.circleButtonText || this.t('circle')}
                                    aria-pressed={currentTool === 'circle'}
                                    style={{ minWidth: 0, flex: 1 }}
                                >
                                    <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
                                        <circle cx="12" cy="12" r="9" strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} />
                                    </svg>
                                    <span className="button-text">{config.circleButtonText || this.t('circle')}</span>
                                </button>
                            )}

                            {(config.enableTriangleTool !== false) && (
                                <button
                                    className={`tool-button ${currentTool === 'triangle' ? 'active' : ''}`}
                                    onClick={() => this.activateTool('triangle')}
                                    title={this.t('measureByTriangleHoldShiftFor')}
                                    aria-label={config.triangleButtonText || this.t('triangle')}
                                    aria-pressed={currentTool === 'triangle'}
                                    style={{ minWidth: 0, flex: 1 }}
                                >
                                    <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4L3 20h18L12 4z" />
                                    </svg>
                                    <span className="button-text">{config.triangleButtonText || this.t('triangle')}</span>
                                </button>
                            )}
                        </div>

                        {(config.showSegmentLabelsToggle !== false || config.showTooltipsToggle !== false || config.showSnappingToggle !== false || config.showPrintReadyButton !== false || config.showOffsetLabelsToggle !== false) && (
                            <div className="collapsible-section">
                                <button
                                    type="button"
                                    className="collapsible-section-header"
                                    onClick={() => this.setState({ showDisplayOptions: !showDisplayOptions })}
                                    aria-expanded={showDisplayOptions}
                                    aria-controls="display-options-content"
                                >
                                    <span className="header-title-row">
                                        <svg className="header-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                                        </svg>
                                        <span>{config.displayOptionsHeaderText || this.t('displayOptions')}</span>
                                    </span>
                                    <svg className="chevron" fill="none" stroke="currentColor" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                                    </svg>
                                </button>
                                {showDisplayOptions && (
                                    <div id="display-options-content" className="collapsible-section-content">
                                        <div className="toggle-options-row">
                                            {config.showSegmentLabelsToggle !== false && (
                                                <div style={{
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    gap: '8px',
                                                    minHeight: '40px',
                                                    padding: '8px 10px',
                                                    borderRadius: '6px',
                                                    backgroundColor: 'rgba(0, 0, 0, 0.02)',
                                                    boxSizing: 'border-box'
                                                }}>
                                                    <svg style={{ flexShrink: 0 }} fill="none" stroke="#64748b" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
                                                    </svg>
                                                    <span style={{
                                                        flex: 1,
                                                        fontSize: '12px',
                                                        fontWeight: 500,
                                                        color: '#475569',
                                                        lineHeight: '1.3'
                                                    }}>{config.segmentLabelText || this.t('showSegmentLabels')}</span>
                                                    <label className="toggle-switch" style={{ flexShrink: 0 }}>
                                                        <input
                                                            type="checkbox"
                                                            checked={this.state.showSegmentLabels}
                                                            onChange={() => this.toggleSegmentLabels()}
                                                            disabled={this.state.currentTool === 'freehand-polyline' || this.state.currentTool === 'freehand-polygon'}
                                                            aria-label={config.segmentLabelText || this.t('showSegmentLabels')}
                                                        />
                                                        <span className="toggle-slider"></span>
                                                    </label>
                                                </div>
                                            )}

                                            {config.showOffsetLabelsToggle !== false && (
                                                <div style={{
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    gap: '8px',
                                                    minHeight: '40px',
                                                    padding: '8px 10px',
                                                    borderRadius: '6px',
                                                    backgroundColor: 'rgba(0, 0, 0, 0.02)',
                                                    boxSizing: 'border-box'
                                                }}>
                                                    <svg style={{ flexShrink: 0 }} fill="none" stroke="#64748b" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 12h14M12 5v4m0 6v4" />
                                                    </svg>
                                                    <span style={{
                                                        flex: 1,
                                                        fontSize: '12px',
                                                        fontWeight: 500,
                                                        color: '#475569',
                                                        lineHeight: '1.3'
                                                    }}>{config.offsetLabelsToggleText || this.t('offsetLabels')}</span>
                                                    <label className="toggle-switch" style={{ flexShrink: 0 }}>
                                                        <input
                                                            type="checkbox"
                                                            checked={this.state.offsetSegmentLabels}
                                                            onChange={() => this.toggleOffsetSegmentLabels()}
                                                            aria-label={config.offsetLabelsToggleText || this.t('offsetLabels')}
                                                        />
                                                        <span className="toggle-slider"></span>
                                                    </label>
                                                </div>
                                            )}

                                            {config.showTooltipsToggle !== false && (
                                                <div style={{
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    gap: '8px',
                                                    minHeight: '40px',
                                                    padding: '8px 10px',
                                                    borderRadius: '6px',
                                                    backgroundColor: 'rgba(0, 0, 0, 0.02)',
                                                    boxSizing: 'border-box'
                                                }}>
                                                    <svg style={{ flexShrink: 0 }} fill="none" stroke="#64748b" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                                                    </svg>
                                                    <span style={{
                                                        flex: 1,
                                                        fontSize: '12px',
                                                        fontWeight: 500,
                                                        color: '#475569',
                                                        lineHeight: '1.3'
                                                    }}>{config.tooltipsToggleText || this.t('showTooltips')}</span>
                                                    <label className="toggle-switch" style={{ flexShrink: 0 }}>
                                                        <input
                                                            type="checkbox"
                                                            checked={this.state.showTooltips}
                                                            onChange={() => this.toggleTooltips()}
                                                            aria-label={config.tooltipsToggleText || this.t('showTooltips')}
                                                        />
                                                        <span className="toggle-slider"></span>
                                                    </label>
                                                </div>
                                            )}

                                            {config.showSnappingToggle !== false && (
                                                <div style={{
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    gap: '8px',
                                                    minHeight: '40px',
                                                    padding: '8px 10px',
                                                    borderRadius: '6px',
                                                    backgroundColor: 'rgba(0, 0, 0, 0.02)',
                                                    boxSizing: 'border-box'
                                                }}>
                                                    <svg style={{ flexShrink: 0 }} fill="none" stroke="#64748b" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" />
                                                    </svg>
                                                    <span style={{
                                                        flex: 1,
                                                        fontSize: '12px',
                                                        fontWeight: 500,
                                                        color: '#475569',
                                                        lineHeight: '1.3'
                                                    }}>{config.snappingToggleText || this.t('enableSnapping')}</span>
                                                    <label className="toggle-switch" style={{ flexShrink: 0 }}>
                                                        <input
                                                            type="checkbox"
                                                            checked={this.state.enableSnapping}
                                                            onChange={() => this.toggleSnapping()}
                                                            aria-label={config.snappingToggleText || this.t('enableSnapping')}
                                                        />
                                                        <span className="toggle-slider"></span>
                                                    </label>
                                                </div>
                                            )}
                                        </div>
                                        {config.showPrintReadyButton !== false && (
                                            <div style={{
                                                display: 'flex',
                                                alignItems: 'center',
                                                gap: '8px',
                                                minHeight: '36px',
                                                padding: '6px 10px',
                                                borderRadius: '6px',
                                                backgroundColor: 'rgba(0, 0, 0, 0.02)',
                                                marginTop: '6px',
                                                boxSizing: 'border-box',
                                                opacity: measurements.length === 0 ? 0.5 : 1
                                            }}>
                                                <svg
                                                    fill="none"
                                                    stroke="#64748b"
                                                    viewBox="0 0 24 24"
                                                    width="14"
                                                    height="14"
                                                    aria-hidden="true"
                                                    style={{ flexShrink: 0 }}
                                                >
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
                                                </svg>
                                                <span style={{
                                                    flex: 1,
                                                    fontSize: '12px',
                                                    fontWeight: 500,
                                                    color: '#475569',
                                                    lineHeight: '1.3'
                                                }}>{this.t('printReadyLabels')}</span>
                                                <label className="toggle-switch" style={{ flexShrink: 0 }}>
                                                    <input
                                                        type="checkbox"
                                                        checked={this.state.printReadyLabels}
                                                        onChange={() => this.togglePrintReadyLabels()}
                                                        disabled={measurements.length === 0}
                                                        title={this.state.printReadyLabels ? this.t('disablePrintReadyLabelSpacing') : this.t('enablePrintReadyLabelSpacingFor')}
                                                        aria-label={this.t('printReadyLabels')}
                                                    />
                                                    <span className="toggle-slider"></span>
                                                </label>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        )}

                        <div style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            gap: '6px',
                            padding: '6px 0 2px 0',
                            alignItems: 'center'
                        }}>
                            {config.enableUndoRedo !== false && (
                                <>
                                    <button
                                        type="button"
                                        className="action-button"
                                        onClick={() => this.undo()}
                                        disabled={!this.canUndo()}
                                        title={this.t('undoButtonTextCtrlZ', { undoButtonText: String(config.undoButtonText || this.t('undo')) })}
                                    >
                                        <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6" />
                                        </svg>
                                        {config.undoButtonText || this.t('undo')}
                                    </button>

                                    <button
                                        type="button"
                                        className="action-button"
                                        onClick={() => this.redo()}
                                        disabled={!this.canRedo()}
                                        title={this.t('redoButtonTextCtrlY', { redoButtonText: String(config.redoButtonText || this.t('redo')) })}
                                    >
                                        <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 10h-10a8 8 0 00-8 8v2M21 10l-6 6m6-6l-6-6" />
                                        </svg>
                                        {config.redoButtonText || this.t('redo')}
                                    </button>
                                </>
                            )}

                            {config.showClearAllButton !== false && (
                                <button
                                    type="button"
                                    className="action-button action-button-danger"
                                    onClick={() => this.clearAllMeasurements()}
                                    disabled={measurements.length === 0}
                                    title={this.t('clearAllMeasurements')}
                                    style={{ marginLeft: 'auto' }}
                                >
                                    <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                    </svg>
                                    {this.t('clearAll')}
                                </button>
                            )}
                        </div>
                    </div>

                    {(config.showCoordinateModeToggle !== false || config.showUnitToggle !== false) && (
                        <div className="collapsible-section">
                            <button
                                type="button"
                                className="collapsible-section-header"
                                onClick={() => this.setState({ showUnits: !showUnits })}
                                aria-expanded={showUnits}
                                aria-controls="units-content"
                            >
                                <span className="header-title-row">
                                    <svg className="header-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 6l3 1m0 0l-3 9a5.002 5.002 0 006.001 0M6 7l3 9M6 7l6-2m6 2l3-1m-3 1l-3 9a5.002 5.002 0 006.001 0M18 7l3 9m-3-9l-6-2m0-2v2m0 16V5m0 16H9m3 0h3" />
                                    </svg>
                                    <span>{config.unitsHeaderText || this.t('unitsCoordinates')}</span>
                                    <span style={{
                                        fontSize: '11px',
                                        fontWeight: 500,
                                        color: '#94a3b8',
                                        marginLeft: '4px',
                                        textTransform: 'uppercase',
                                        letterSpacing: '0.03em'
                                    }}>
                                        {this.getUnitName(this.state.currentLinearUnit)} / {this.getUnitName(this.state.currentAreaUnit)}
                                    </span>
                                </span>
                                <svg className="chevron" fill="none" stroke="currentColor" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                                </svg>
                            </button>
                            {showUnits && (
                                <div id="units-content" className="collapsible-section-content">
                                    <div className="unit-selectors">
                                        {config.showCoordinateModeToggle !== false && (
                                            <>
                                                <div className="unit-group">
                                                    <label className="unit-label">{this.t('coordinateDisplay')}</label>
                                                    <select
                                                        value={this.state.coordinateDisplayMode}
                                                        onChange={(e) => {
                                                            this.setState({ coordinateDisplayMode: e.target.value as 'webmercator' | 'input' }, () => {
                                                                this.refreshPointLabels();
                                                                this.applyTooltipOptions();
                                                                this.hideCoordinateReadout();
                                                            });
                                                        }}
                                                    >
                                                        <option value="webmercator">{this.t('webMercator')}</option>
                                                        {this.state.jimuMapView && this.state.jimuMapView.view.spatialReference &&
                                                            !this.state.jimuMapView.view.spatialReference.isWebMercator && (
                                                                <option value="input">
                                                                    {this.t('inputSpatialReference', { spatialReference: String(this.getSpatialReferenceLabel(this.state.jimuMapView.view.spatialReference)) })}
                                                                </option>
                                                            )}
                                                    </select>
                                                </div>

                                                {this.state.coordinateDisplayMode === 'webmercator' && (
                                                    <div className="unit-group">
                                                        <label className="unit-label">{this.t('coordinateFormat')}</label>
                                                        <select
                                                            value={this.state.coordinateFormat}
                                                            onChange={(e) => {
                                                                this.setState({ coordinateFormat: e.target.value as 'decimal' | 'dms' | 'ddm' }, () => {
                                                                    this.refreshPointLabels();
                                                                });
                                                            }}
                                                        >
                                                            <option value="decimal">{this.t('decimalDegreesDd')}</option>
                                                            <option value="dms">{this.t('degreesMinutesSecondsDms')}</option>
                                                            <option value="ddm">{this.t('degreesDecimalMinutesDdm')}</option>
                                                        </select>
                                                    </div>
                                                )}
                                            </>
                                        )}

                                        {config.showUnitToggle !== false && (
                                            <>
                                                <div className="unit-group">
                                                    <label className="unit-label">{this.t('linearUnit')}</label>
                                                    <select
                                                        value={this.state.currentLinearUnit}
                                                        onChange={(e) => {
                                                            const newUnit = e.target.value;
                                                            this.setState({ currentLinearUnit: newUnit });
                                                            this.convertAllMeasurementsToNewLinearUnit(newUnit);
                                                        }}
                                                    >
                                                        <option value="miles">{this.t('miles')}</option>
                                                        <option value="kilometers">{this.t('kilometers')}</option>
                                                        <option value="meters">{this.t('meters')}</option>
                                                        <option value="feet">{this.t('feet')}</option>
                                                        <option value="yards">{this.t('yards')}</option>
                                                        {this.getCustomLinearUnits()
                                                            .filter(u => u.addToDropdown)
                                                            .map(u => (
                                                                <option key={u.name} value={u.name}>{u.label}</option>
                                                            ))
                                                        }
                                                    </select>
                                                </div>

                                                <div className="unit-group">
                                                    <label className="unit-label">{this.t('areaUnit')}</label>
                                                    <select
                                                        value={this.state.currentAreaUnit}
                                                        onChange={(e) => {
                                                            const newUnit = e.target.value;
                                                            this.setState({ currentAreaUnit: newUnit });
                                                            this.convertAllMeasurementsToNewAreaUnit(newUnit);
                                                        }}
                                                    >
                                                        <option value="square-meters">{this.t('squareMeters')}</option>
                                                        <option value="square-kilometers">{this.t('squareKilometers')}</option>
                                                        <option value="square-feet">{this.t('squareFeet')}</option>
                                                        <option value="square-miles">{this.t('squareMiles')}</option>
                                                        <option value="acres">{this.t('acres')}</option>
                                                        <option value="hectares">{this.t('hectares')}</option>
                                                        {this.getCustomAreaUnits()
                                                            .filter(u => u.addToDropdown)
                                                            .map(u => (
                                                                <option key={u.name} value={u.name}>{u.label}</option>
                                                            ))
                                                        }
                                                    </select>
                                                </div>
                                            </>
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    {measurements.length > 0 && config.showStatisticsToggle !== false && (
                        <div className="collapsible-section">
                            <button
                                type="button"
                                className="collapsible-section-header"
                                onClick={() => this.setState({ showStatistics: !showStatistics })}
                                aria-expanded={showStatistics}
                                aria-controls="statistics-content"
                            >
                                <span className="header-title-row">
                                    <svg className="header-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                                    </svg>
                                    <span>{config.statisticsHeaderText || this.t('summaryStatistics')}</span>
                                    <span style={{
                                        fontSize: '11px',
                                        fontWeight: 500,
                                        color: '#94a3b8',
                                        marginLeft: '4px'
                                    }}>
                                        ({stats.totalMeasurements})
                                    </span>
                                </span>
                                <svg className="chevron" fill="none" stroke="currentColor" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                                </svg>
                            </button>
                            {showStatistics && (
                                <div id="statistics-content" className="collapsible-section-content">
                                    <div className="stats-grid" role="region" aria-label={this.t('summaryStatistics')}>
                                        <div className="stat-item">
                                            <div className="stat-label">{this.t('totalMeasurements')}</div>
                                            <div className="stat-value">{stats.totalMeasurements}</div>
                                        </div>
                                        {stats.totalSegments > 0 && (
                                            <div className="stat-item">
                                                <div className="stat-label">{this.t('totalSegments')}</div>
                                                <div className="stat-value">{stats.totalSegments}</div>
                                            </div>
                                        )}
                                        {stats.pointMeasurements > 0 && (
                                            <div className="stat-item">
                                                <div className="stat-label">{this.t('pointCount')}</div>
                                                <div className="stat-value">{stats.pointMeasurements}</div>
                                            </div>
                                        )}
                                        {stats.distanceMeasurements > 0 && (
                                            <div className="stat-item">
                                                <div className="stat-label">{this.t('distanceCount')}</div>
                                                <div className="stat-value">{stats.distanceMeasurements}</div>
                                            </div>
                                        )}
                                        {stats.areaMeasurements > 0 && (
                                            <div className="stat-item">
                                                <div className="stat-label">{this.t('areaCount')}</div>
                                                <div className="stat-value">{stats.areaMeasurements}</div>
                                            </div>
                                        )}
                                        {stats.circleMeasurements > 0 && (
                                            <div className="stat-item">
                                                <div className="stat-label">{this.t('circleCount')}</div>
                                                <div className="stat-value">{stats.circleMeasurements}</div>
                                            </div>
                                        )}
                                        {stats.totalDistance > 0 && (
                                            <div className="stat-item">
                                                <div className="stat-label">{this.t('totalDistance')}</div>
                                                <div className="stat-value">
                                                    {this.formatMeasure(stats.totalDistance, this.state.currentLinearUnit)}
                                                </div>
                                            </div>
                                        )}
                                        {stats.distanceMeasurements > 0 && (
                                            <div className="stat-item">
                                                <div className="stat-label">{this.t('avgDistance')}</div>
                                                <div className="stat-value">
                                                    {this.formatMeasure(stats.avgDistance, this.state.currentLinearUnit)}
                                                </div>
                                            </div>
                                        )}
                                        {stats.totalArea > 0 && (
                                            <div className="stat-item">
                                                <div className="stat-label">{this.t('totalArea')}</div>
                                                <div className="stat-value">
                                                    {this.formatMeasure(stats.totalArea, this.state.currentAreaUnit)}
                                                </div>
                                            </div>
                                        )}
                                        {(stats.areaMeasurements > 0 || stats.circleMeasurements > 0) && (
                                            <div className="stat-item">
                                                <div className="stat-label">{this.t('avgArea')}</div>
                                                <div className="stat-value">
                                                    {this.formatMeasure(stats.avgArea, this.state.currentAreaUnit)}
                                                </div>
                                            </div>
                                        )}
                                        {stats.totalPerimeter > 0 && (
                                            <>
                                                <div className="stat-item">
                                                    <div className="stat-label">{this.t('totalPerimeter')}</div>
                                                    <div className="stat-value">
                                                        {this.formatMeasure(stats.totalPerimeter, this.state.currentLinearUnit)}
                                                    </div>
                                                </div>
                                                {stats.totalSegments > 0 && (
                                                    <div className="stat-item">
                                                        <div className="stat-label">{this.t('avgSegmentLength')}</div>
                                                        <div className="stat-value">
                                                            {this.formatMeasure((stats.totalDistance + stats.totalPerimeter) / stats.totalSegments, this.state.currentLinearUnit)}
                                                        </div>
                                                    </div>
                                                )}
                                            </>
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>
                    )}
                    </>)}

                    {this.state.restoreBannerCount !== null && (
                        <div className="restore-banner" role="status">
                            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                            </svg>
                            <span className="restore-banner-text">
                                {(this.state.restoreBannerCount === 1 ? this.t('restoreBannerCountMeasurementFromYourLastSession', { restoreBannerCount: String(this.state.restoreBannerCount) }) : this.t('restoreBannerCountMeasurementsFromYourLastSession', { restoreBannerCount: String(this.state.restoreBannerCount) }))}
                            </span>
                            <button
                                type="button"
                                className="restore-banner-action"
                                onClick={() => this.restoreSavedSession()}
                            >
                                {this.t('restore')}
                            </button>
                            <button
                                type="button"
                                className="restore-banner-dismiss"
                                onClick={() => this.dismissSavedSession()}
                                title={this.t('discardSavedSession')}
                                aria-label={this.t('discardSavedSession')}
                            >
                                <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" width="13" height="13" aria-hidden="true">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                </svg>
                            </button>
                        </div>
                    )}

                    {currentTool === 'edit' && this.renderDrawModeBanner(currentTool, config)}

                    <div className="measurements-section">
                        {(() => {
                            const detailMeasurement = this.state.detailViewMeasurementId
                                ? measurements.find(m => m.id === this.state.detailViewMeasurementId)
                                : null;
                            if (detailMeasurement) return this.renderDetailView(detailMeasurement, config);
                            return null;
                        })()}
                        {!(this.state.detailViewMeasurementId && measurements.some(m => m.id === this.state.detailViewMeasurementId)) && (<>
                            <div className="section-header" style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                padding: '6px 4px',
                                borderBottom: '1px solid #e5e7eb'
                            }}>
                                <h3 className="section-title" style={{ margin: 0, fontSize: '13px', fontWeight: '600', color: '#334155' }}>
                                    {config.measurementsHeaderText || this.t('measurements')} ({(() => {
                                        const q = this.state.measurementFilter.trim().toLowerCase();
                                        const filteredCount = q ? measurements.filter(m => m.label.toLowerCase().includes(q) || m.type.toLowerCase().includes(q)).length : measurements.length;
                                        return q ? `${filteredCount} of ${measurements.length}` : measurements.length;
                                    })()})
                                </h3>
                                <div className="header-actions" style={{ display: 'flex', gap: '6px' }}>
                                    {config.enableMultiSelect !== false && measurements.length >= 2 && !this.state.selectMode && (
                                        <button
                                            type="button"
                                            className="icon-button select-mode-button"
                                            onClick={() => this.toggleSelectMode()}
                                            title={this.t('selectMultipleMeasurements')}
                                            aria-label={this.t('enterMultiSelectMode')}
                                        >
                                            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
                                            </svg>
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        className="icon-button shortcuts-help-button"
                                        onClick={() => this.setState({ showShortcutsHelp: true })}
                                        title={this.t('keyboardShortcuts')}
                                        aria-label={this.t('showKeyboardShortcuts')}
                                    >
                                        <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                                        </svg>
                                    </button>
                                    {config.showExportButton !== false && (
                                        <DropdownMenu>
                                            <div style={{
                                                position: 'relative',
                                                display: 'inline-block',
                                                zIndex: this.state.exportAllDropdownOpen ? 9998 : 1
                                            }}>
                                                <DropdownMenuTrigger
                                                    id="export-all-trigger"
                                                    ref={(el) => {
                                                        this.exportAllTriggerRef = el;
                                                    }}
                                                    className="tool-button"
                                                    isOpen={this.state.exportAllDropdownOpen}
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        this.toggleExportAllDropdown();
                                                    }}
                                                    disabled={measurements.length === 0}
                                                    title={this.t('exportAllMeasurements')}
                                                    aria-label={this.t('exportAllMeasurements')}
                                                    style={{
                                                        padding: '6px 10px',
                                                        display: 'flex',
                                                        alignItems: 'center',
                                                        gap: '4px',
                                                        fontSize: '13px'
                                                    }}
                                                >
                                                    <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                                                    </svg>
                                                    <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" width="12" height="12" style={{ opacity: 0.6 }} aria-hidden="true" focusable="false">
                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                                                    </svg>
                                                </DropdownMenuTrigger>
                                                {this.state.exportAllDropdownOpen && (
                                                    <DropdownMenuContent triggerRef={this.exportAllTriggerRef} aria-labelledby="export-all-trigger">
                                                        <DropdownMenuItem
                                                            onClick={() => {
                                                                this.exportAllToCSV();
                                                                this.closeAllDropdowns();
                                                            }}
                                                        >
                                                            <svg className="menu-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 17v-2a4 4 0 014-4h4M3 3h7l4 4h7v2M3 3v18h18V9" />
                                                            </svg>
                                                            {this.t('csv')}
                                                        </DropdownMenuItem>
                                                        <DropdownMenuItem
                                                            onClick={() => {
                                                                this.closeAllDropdowns();
                                                                this.setState({
                                                                    showPDFExportDialog: true,
                                                                    pendingPDFExport: { kind: 'all' }
                                                                });
                                                            }}
                                                        >
                                                            <svg className="menu-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                                                            </svg>
                                                            {this.t('pdf')}
                                                        </DropdownMenuItem>
                                                        <DropdownMenuSeparator />
                                                        <DropdownMenuItem
                                                            onClick={() => {
                                                                this.exportAllToJSON();
                                                                this.closeAllDropdowns();
                                                            }}
                                                        >
                                                            <svg className="menu-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
                                                            </svg>
                                                            {this.t('json')}
                                                        </DropdownMenuItem>
                                                        <DropdownMenuItem
                                                            onClick={() => {
                                                                this.exportAllToGeoJSON();
                                                                this.closeAllDropdowns();
                                                            }}
                                                        >
                                                            <svg className="menu-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
                                                            </svg>
                                                            {this.t('geoJSON')}
                                                        </DropdownMenuItem>
                                                    </DropdownMenuContent>
                                                )}
                                            </div>
                                        </DropdownMenu>
                                    )}

                                    {config.showImportButton !== false && (
                                        <>
                                            <input
                                                type="file"
                                                id="geojson-import-input"
                                                accept=".geojson,.json"
                                                onChange={(e) => this.handleGeoJSONImport(e)}
                                                style={{
                                                    position: 'absolute',
                                                    width: '1px',
                                                    height: '1px',
                                                    padding: 0,
                                                    margin: '-1px',
                                                    overflow: 'hidden',
                                                    clip: 'rect(0, 0, 0, 0)',
                                                    whiteSpace: 'nowrap',
                                                    border: 0
                                                }}
                                                ref={(ref) => { this.fileInputRef = ref; }}
                                                aria-label={this.t('importGeoJSONFile')}
                                            />
                                            <button
                                                className="tool-button"
                                                onClick={() => this.fileInputRef?.click()}
                                                title={this.t('importGeoJSONMeasurements')}
                                                aria-label={this.t('importGeoJSONMeasurements')}
                                                aria-controls="geojson-import-input"
                                                style={{
                                                    padding: '6px 10px',
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    gap: '4px',
                                                    fontSize: '13px'
                                                }}
                                            >
                                                <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M9 19l3 3m0 0l3-3m-3 3V10" />
                                                </svg>
                                                <span className="sr-only">{this.t('import')}</span>
                                            </button>
                                        </>
                                    )}
                                </div>
                            </div>

                            {measurements.length >= 5 && (
                                <div className="search-row">
                                    <svg className="search-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                                    </svg>
                                    <input
                                        type="text"
                                        className="search-input"
                                        placeholder={this.t('filterMeasurements')}
                                        value={this.state.measurementFilter}
                                        onChange={(e) => this.setState({ measurementFilter: e.target.value, visibleMeasurementCount: 50 })}
                                        aria-label={this.t('filterMeasurementsByNameOrType')}
                                    />
                                    {this.state.measurementFilter && (
                                        <button
                                            type="button"
                                            className="search-clear"
                                            onClick={() => this.setState({ measurementFilter: '', visibleMeasurementCount: 50 })}
                                            title={this.t('clearFilter')}
                                            aria-label={this.t('clearFilter')}
                                        >
                                            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" width="12" height="12" aria-hidden="true">
                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                            </svg>
                                        </button>
                                    )}
                                    {config.enableSortOptions !== false && (
                                        <select
                                            className="sort-select"
                                            value={this.state.sortOrder}
                                            onChange={(e) => this.setState({ sortOrder: e.target.value as any, visibleMeasurementCount: 50 })}
                                            aria-label={this.t('sortMeasurements')}
                                            title={this.t('sortMeasurements')}
                                        >
                                            <option value="newest">{this.t('newest')}</option>
                                            <option value="oldest">{this.t('oldest')}</option>
                                            <option value="name">{this.t('name')}</option>
                                            <option value="type">{this.t('type')}</option>
                                        </select>
                                    )}
                                </div>
                            )}

                            {this.state.selectMode && (
                                <div className="select-action-bar" role="toolbar" aria-label={this.t('bulkActions')}>
                                    <span className="select-count">
                                        {this.t('selectedIdsCountSelected', { selectedIdsCount: String(this.state.selectedIds.size) })}
                                    </span>
                                    <button
                                        type="button"
                                        className="select-bar-button"
                                        disabled={this.state.selectedIds.size === 0}
                                        onClick={() => this.exportSelectedToGeoJSON()}
                                        title={this.t('exportSelectedAsGeoJSON')}
                                    >
                                        <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" width="13" height="13" aria-hidden="true">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                                        </svg>
                                        {this.t('export')}
                                    </button>
                                    <button
                                        type="button"
                                        className="select-bar-button select-bar-button-danger"
                                        disabled={this.state.selectedIds.size === 0}
                                        onClick={() => this.deleteSelected()}
                                        title={this.t('deleteSelected')}
                                    >
                                        <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" width="13" height="13" aria-hidden="true">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                        </svg>
                                        {this.t('delete')}
                                    </button>
                                    <button
                                        type="button"
                                        className="select-bar-button select-bar-cancel"
                                        onClick={() => this.toggleSelectMode()}
                                    >
                                        {this.t('cancel')}
                                    </button>
                                </div>
                            )}

                            <div
                                ref={(el) => { this.listScrollRef = el; }}
                                style={{
                                    flex: 1,
                                    overflowY: 'auto',
                                    overflowX: 'hidden',
                                    minHeight: 0
                                }}
                            >
                                {measurements.length === 0 ? (
                                    <div className="empty-state">
                                        <svg className="empty-state-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24" width="40" height="40" aria-hidden="true" focusable="false">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
                                        </svg>
                                        <p>{config.emptyStateMessage || this.t('noMeasurementsYet')}</p>
                                        <p className="empty-hint">{config.emptyStateHint || this.t('pickAToolAboveToStart')}</p>
                                    </div>
                                ) : (() => {
                                    // Filter + sort + page the list — see #11 (paged list instead of virtualization) and #23 (search)
                                    const filterQuery = this.state.measurementFilter.trim().toLowerCase();
                                    const filtered = filterQuery
                                        ? measurements.filter(m => m.label.toLowerCase().includes(filterQuery) || m.type.toLowerCase().includes(filterQuery))
                                        : measurements;
                                    if (filtered.length === 0) {
                                        return (
                                            <div className="empty-state">
                                                <svg className="empty-state-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24" width="40" height="40" aria-hidden="true">
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                                                </svg>
                                                <p>{this.t('noMatches')}</p>
                                                <p className="empty-hint">{this.t('noMeasurementsMatchMeasurementFilter', { measurementFilter: String(this.state.measurementFilter) })}</p>
                                            </div>
                                        );
                                    }
                                    const sorted = this.sortMeasurements(filtered);
                                    const visible = sorted.slice(0, this.state.visibleMeasurementCount);
                                    const hidden = sorted.length - visible.length;
                                    const nearMeAvailable = this.canSendToNearMe();
                                    const visibleIds = visible.map(m => m.id);
                                    const allVisibleSelected = this.state.selectMode && visibleIds.length > 0 && visibleIds.every(id => this.state.selectedIds.has(id));
                                    return (
                                        <div className="measurements-list" role="list" aria-label={this.t('measurements')}>
                                            {this.state.selectMode && (
                                                <label className="select-all-row">
                                                    <input
                                                        type="checkbox"
                                                        checked={allVisibleSelected}
                                                        onChange={() => this.toggleSelectAll(visibleIds)}
                                                        aria-label={this.t('selectAllVisibleMeasurements')}
                                                    />
                                                    <span>{this.t('selectAllVisible')}</span>
                                                </label>
                                            )}
                                            {visible.map(measurement => {
                                                const canEditVertices = (config.enableVertexEditTool !== false) && measurement.type !== 'point' && measurement.type !== 'circle';
                                                const isChecked = this.state.selectedIds.has(measurement.id);
                                                return (
                                                    <div
                                                        key={measurement.id}
                                                        className={`measurement-card ${this.state.selectMode && isChecked ? 'is-selected' : ''}`}
                                                        role="listitem"
                                                        style={{ borderLeftColor: measurement.color, borderLeftWidth: '4px', borderLeftStyle: 'solid' }}
                                                    >
                                                        <div
                                                            className="card-header"
                                                            role="button"
                                                            tabIndex={0}
                                                            aria-label={this.state.selectMode ? (isChecked ? this.t('deselectLabel', { label: String(measurement.label) }) : this.t('selectLabel', { label: String(measurement.label) })) : this.t('openDetailsForLabel', { label: String(measurement.label) })}
                                                            onClick={() => this.openDetailView(measurement.id)}
                                                            onKeyDown={(e) => {
                                                                if (e.key === 'Enter' || e.key === ' ') {
                                                                    e.preventDefault();
                                                                    this.openDetailView(measurement.id);
                                                                }
                                                            }}
                                                        >
                                                            {this.state.selectMode && (
                                                                <input
                                                                    type="checkbox"
                                                                    className="card-select-checkbox"
                                                                    checked={isChecked}
                                                                    onChange={() => this.toggleSelected(measurement.id)}
                                                                    onClick={(e) => e.stopPropagation()}
                                                                    aria-label={this.t('selectLabel', { label: String(measurement.label) })}
                                                                />
                                                            )}
                                                            <div className="card-title-row">
                                                                <button
                                                                    type="button"
                                                                    className="card-color-swatch"
                                                                    aria-label={this.t('changeColorForLabel', { label: String(measurement.label) })}
                                                                    title={this.t('changeColor')}
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        this.setState(prev => ({
                                                                            colorPickerForId: prev.colorPickerForId === measurement.id ? null : measurement.id,
                                                                            overflowDropdownOpen: {},
                                                                            exportDropdownOpen: {}
                                                                        }));
                                                                    }}
                                                                    style={{ backgroundColor: measurement.color }}
                                                                />
                                                                <span className="card-type-icon" aria-hidden="true">
                                                                    <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" width="14" height="14" focusable="false">
                                                                        {measurement.type === 'point' && (
                                                                            <>
                                                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                                                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                                                                            </>
                                                                        )}
                                                                        {measurement.type === 'distance' && (
                                                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
                                                                        )}
                                                                        {measurement.type === 'area' && (
                                                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 5a1 1 0 011-1h4a1 1 0 011 1v7a1 1 0 001 1h4a1 1 0 001-1V5a1 1 0 011-1h4a1 1 0 011 1v14a1 1 0 01-1 1H5a1 1 0 01-1-1V5z" />
                                                                        )}
                                                                        {measurement.type === 'circle' && (
                                                                            <circle cx="12" cy="12" r="9" strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} />
                                                                        )}
                                                                        {measurement.type === 'triangle' && (
                                                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4L3 20h18L12 4z" />
                                                                        )}
                                                                    </svg>
                                                                </span>
                                                                <span className="sr-only">{this.t('colorColor', { color: String(measurement.color) })}</span>
                                                                {this.state.renamingMeasurementId === measurement.id ? (
                                                                    <input
                                                                        type="text"
                                                                        className="measurement-name-input"
                                                                        autoFocus
                                                                        value={this.state.renamingValue}
                                                                        onClick={(e) => e.stopPropagation()}
                                                                        onChange={(e) => this.setState({ renamingValue: e.target.value })}
                                                                        onBlur={() => this.renameMeasurement(measurement.id, this.state.renamingValue)}
                                                                        onKeyDown={(e) => {
                                                                            e.stopPropagation();
                                                                            if (e.key === 'Enter') {
                                                                                e.preventDefault();
                                                                                this.renameMeasurement(measurement.id, this.state.renamingValue);
                                                                            } else if (e.key === 'Escape') {
                                                                                e.preventDefault();
                                                                                this.setState({ renamingMeasurementId: null, renamingValue: '' });
                                                                            }
                                                                        }}
                                                                        aria-label={this.t('editMeasurementName')}
                                                                        maxLength={80}
                                                                    />
                                                                ) : (
                                                                    <span
                                                                        className="measurement-name"
                                                                        onDoubleClick={(e) => {
                                                                            e.stopPropagation();
                                                                            this.setState({ renamingMeasurementId: measurement.id, renamingValue: measurement.label });
                                                                        }}
                                                                        title={this.t('doubleClickToRename')}
                                                                    >
                                                                        {measurement.label}
                                                                    </span>
                                                                )}
                                                                {measurement.segments && measurement.segments.length > 0 && (
                                                                    <span className="jimu-badge jimu-badge-light" aria-label={(measurement.type === 'distance' ? this.t('segmentsCountSegments', { segmentsCount: String(measurement.segments.length) }) : this.t('segmentsCountEdges', { segmentsCount: String(measurement.segments.length) }))}>
                                                                        {measurement.segments.length} {measurement.type === 'distance' ? 'seg' : 'edges'}
                                                                    </span>
                                                                )}
                                                                {this.state.colorPickerForId === measurement.id && (
                                                                    <div
                                                                        className="color-picker-popover"
                                                                        onClick={(e) => e.stopPropagation()}
                                                                        role="dialog"
                                                                        aria-label={this.t('chooseColor')}
                                                                    >
                                                                        {this.colorPalette.map((c) => (
                                                                            <button
                                                                                key={c}
                                                                                type="button"
                                                                                className={`color-swatch ${measurement.color === c ? 'is-selected' : ''}`}
                                                                                aria-label={this.t('colorC', { c: String(c) })}
                                                                                aria-pressed={measurement.color === c}
                                                                                style={{ backgroundColor: c }}
                                                                                onClick={() => this.setMeasurementColor(measurement.id, c)}
                                                                            />
                                                                        ))}
                                                                    </div>
                                                                )}
                                                            </div>
                                                            <div className="card-actions" onClick={(e) => e.stopPropagation()}>
                                                                <DropdownMenu>
                                                                    <div style={{
                                                                        position: 'relative',
                                                                        display: 'inline-block',
                                                                        zIndex: this.state.exportDropdownOpen[measurement.id] ? 9998 : 1
                                                                    }}>
                                                                        <DropdownMenuTrigger
                                                                            id={`export-trigger-${measurement.id}`}
                                                                            ref={(el) => {
                                                                                this.exportTriggerRefs.set(measurement.id, el);
                                                                            }}
                                                                            className="icon-button"
                                                                            isOpen={this.state.exportDropdownOpen[measurement.id]}
                                                                            onClick={(e) => {
                                                                                e.stopPropagation();
                                                                                this.toggleExportDropdown(measurement.id);
                                                                            }}
                                                                            title={this.t('export')}
                                                                            aria-label={this.t('exportLabel', { label: String(measurement.label) })}
                                                                        >
                                                                            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
                                                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                                                                            </svg>
                                                                        </DropdownMenuTrigger>
                                                                        {this.state.exportDropdownOpen[measurement.id] && (
                                                                            <DropdownMenuContent triggerRef={this.exportTriggerRefs.get(measurement.id) || undefined} aria-labelledby={`export-trigger-${measurement.id}`}>
                                                                                <DropdownMenuItem
                                                                                    onClick={() => {
                                                                                        this.exportMeasurementToCSV(measurement);
                                                                                        this.closeAllDropdowns();
                                                                                    }}
                                                                                >
                                                                                    <svg className="menu-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                                                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 17v-2a4 4 0 014-4h4M3 3h7l4 4h7v2M3 3v18h18V9" />
                                                                                    </svg>
                                                                                    {this.t('csv')}
                                                                                </DropdownMenuItem>
                                                                                <DropdownMenuItem
                                                                                    onClick={() => {
                                                                                        this.closeAllDropdowns();
                                                                                        this.setState({
                                                                                            showPDFExportDialog: true,
                                                                                            pendingPDFExport: { kind: 'one', measurement }
                                                                                        });
                                                                                    }}
                                                                                >
                                                                                    <svg className="menu-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                                                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                                                                                    </svg>
                                                                                    {this.t('pdf')}
                                                                                </DropdownMenuItem>
                                                                                <DropdownMenuSeparator />
                                                                                <DropdownMenuItem
                                                                                    onClick={() => {
                                                                                        this.exportMeasurementToJSON(measurement);
                                                                                        this.closeAllDropdowns();
                                                                                    }}
                                                                                >
                                                                                    <svg className="menu-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                                                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
                                                                                    </svg>
                                                                                    {this.t('json')}
                                                                                </DropdownMenuItem>
                                                                                <DropdownMenuItem
                                                                                    onClick={() => {
                                                                                        this.exportMeasurementToGeoJSON(measurement);
                                                                                        this.closeAllDropdowns();
                                                                                    }}
                                                                                >
                                                                                    <svg className="menu-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                                                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
                                                                                    </svg>
                                                                                    {this.t('geoJSON')}
                                                                                </DropdownMenuItem>
                                                                            </DropdownMenuContent>
                                                                        )}
                                                                    </div>
                                                                </DropdownMenu>
                                                                <button
                                                                    className="icon-button"
                                                                    onClick={(e) => { e.stopPropagation(); this.zoomToMeasurement(measurement); }}
                                                                    title={this.t('zoomToMeasurement')}
                                                                    aria-label={this.t('zoomToLabel', { label: String(measurement.label) })}
                                                                >
                                                                    <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
                                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM10 7v3m0 0v3m0-3h3m-3 0H7" />
                                                                    </svg>
                                                                </button>
                                                                <DropdownMenu>
                                                                    <div style={{
                                                                        position: 'relative',
                                                                        display: 'inline-block',
                                                                        zIndex: this.state.overflowDropdownOpen[measurement.id] ? 9998 : 1
                                                                    }}>
                                                                        <DropdownMenuTrigger
                                                                            id={`overflow-trigger-${measurement.id}`}
                                                                            ref={(el) => {
                                                                                this.overflowTriggerRefs.set(measurement.id, el);
                                                                            }}
                                                                            className="icon-button"
                                                                            isOpen={this.state.overflowDropdownOpen[measurement.id]}
                                                                            onClick={(e) => {
                                                                                e.stopPropagation();
                                                                                this.toggleOverflowDropdown(measurement.id);
                                                                            }}
                                                                            title={this.t('moreActions')}
                                                                            aria-label={this.t('moreActionsForLabel', { label: String(measurement.label) })}
                                                                        >
                                                                            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
                                                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M12 5v.01M12 12v.01M12 19v.01" />
                                                                            </svg>
                                                                        </DropdownMenuTrigger>
                                                                        {this.state.overflowDropdownOpen[measurement.id] && (
                                                                            <DropdownMenuContent triggerRef={this.overflowTriggerRefs.get(measurement.id) || undefined} aria-labelledby={`overflow-trigger-${measurement.id}`}>
                                                                                <DropdownMenuItem
                                                                                    onClick={() => {
                                                                                        this.closeAllDropdowns();
                                                                                        this.setState({ renamingMeasurementId: measurement.id, renamingValue: measurement.label });
                                                                                    }}
                                                                                >
                                                                                    <svg className="menu-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                                                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                                                                                    </svg>
                                                                                    {this.t('rename')}
                                                                                </DropdownMenuItem>
                                                                                <DropdownMenuItem
                                                                                    onClick={() => {
                                                                                        this.duplicateMeasurement(measurement.id);
                                                                                        this.closeAllDropdowns();
                                                                                    }}
                                                                                >
                                                                                    <svg className="menu-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                                                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                                                                                    </svg>
                                                                                    {this.t('duplicate')}
                                                                                </DropdownMenuItem>
                                                                                {canEditVertices && (
                                                                                    <DropdownMenuItem
                                                                                        onClick={() => {
                                                                                            this.editMeasurementVertices(measurement.id);
                                                                                            this.closeAllDropdowns();
                                                                                        }}
                                                                                    >
                                                                                        <svg className="menu-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                                                                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.121 4.121a3 3 0 114.243 4.243L7.5 19.243l-4.243 1.06 1.06-4.242L14.121 4.121z" />
                                                                                        </svg>
                                                                                        {this.state.editingMeasurementId === measurement.id ? this.t('stopEditing') : this.t('editVertices')}
                                                                                    </DropdownMenuItem>
                                                                                )}
                                                                                {nearMeAvailable && (
                                                                                    <DropdownMenuItem
                                                                                        onClick={() => {
                                                                                            this.closeAllDropdowns();
                                                                                            this.sendMeasurementToNearMe(measurement.id);
                                                                                        }}
                                                                                    >
                                                                                        <svg className="menu-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                                                                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a2 2 0 01-2.828 0l-4.243-4.243a8 8 0 1111.314 0z" />
                                                                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                                                                                        </svg>
                                                                                        {this.t('setAsNearMeLocation')}
                                                                                    </DropdownMenuItem>
                                                                                )}
                                                                                <DropdownMenuSeparator />
                                                                                <DropdownMenuItem
                                                                                    onClick={() => {
                                                                                        this.deleteMeasurement(measurement.id);
                                                                                        this.closeAllDropdowns();
                                                                                    }}
                                                                                >
                                                                                    <svg className="menu-icon" fill="none" stroke="#dc2626" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                                                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                                                                    </svg>
                                                                                    <span style={{ color: '#dc2626' }}>{this.t('delete')}</span>
                                                                                </DropdownMenuItem>
                                                                            </DropdownMenuContent>
                                                                        )}
                                                                    </div>
                                                                </DropdownMenu>
                                                                <span
                                                                    className="card-expand-chevron"
                                                                    aria-hidden="true"
                                                                >
                                                                    <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" width="16" height="16" focusable="false">
                                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                                                                    </svg>
                                                                </span>
                                                            </div>
                                                        </div>

                                                    </div>
                                                );
                                            })}
                                            {hidden > 0 && (
                                                <button
                                                    type="button"
                                                    className="show-more-button"
                                                    onClick={() => this.setState(prev => ({ visibleMeasurementCount: prev.visibleMeasurementCount + 50 }))}
                                                >
                                                    {this.t('showValueMoreMeasurements', { value: String(Math.min(50, hidden)) })}
                                                    <span className="show-more-hint"> {this.t('hiddenRemaining', { hidden: String(hidden) })}</span>
                                                </button>
                                            )}
                                        </div>
                                    );
                                })()}
                            </div>
                        </>)}
                    </div>

                </div>

                {this.state.showClearAllDialog && (
                    <>
                        <div
                            aria-hidden="true"
                            style={{
                                position: 'fixed',
                                top: 0,
                                left: 0,
                                right: 0,
                                bottom: 0,
                                backgroundColor: 'rgba(0, 0, 0, 0.5)',
                                zIndex: 100000,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center'
                            }}
                            onClick={() => this.setState({ showClearAllDialog: false })}
                        />
                        <div
                            role="alertdialog"
                            aria-modal="true"
                            aria-labelledby="clear-dialog-title"
                            aria-describedby="clear-dialog-title"
                            tabIndex={-1}
                            ref={(el) => el?.focus()}
                            onKeyDown={(e) => {
                                if (e.key === 'Escape') {
                                    this.setState({ showClearAllDialog: false });
                                }
                                // Focus trap
                                if (e.key === 'Tab') {
                                    const focusable = e.currentTarget.querySelectorAll('button:not([disabled])') as NodeListOf<HTMLElement>;
                                    const first = focusable[0];
                                    const last = focusable[focusable.length - 1];
                                    if (e.shiftKey && document.activeElement === first) {
                                        e.preventDefault();
                                        last?.focus();
                                    } else if (!e.shiftKey && document.activeElement === last) {
                                        e.preventDefault();
                                        first?.focus();
                                    }
                                }
                            }}
                            style={{
                                position: 'fixed',
                                top: '50%',
                                left: '50%',
                                transform: 'translate(-50%, -50%)',
                                backgroundColor: '#1e293b',
                                borderRadius: '8px',
                                padding: '24px',
                                minWidth: '320px',
                                maxWidth: '90%',
                                zIndex: 100001,
                                boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.3), 0 10px 10px -5px rgba(0, 0, 0, 0.2)',
                                color: 'white'
                            }}
                        >
                            <div
                                id="clear-dialog-title"
                                style={{
                                    fontSize: '16px',
                                    fontWeight: '600',
                                    marginBottom: '16px',
                                    color: '#f1f5f9'
                                }}
                            >
                                {config.clearDialogTitle || this.t('areYouSureYouWantTo')}
                            </div>
                            <div style={{
                                display: 'flex',
                                gap: '12px',
                                justifyContent: 'flex-end'
                            }}>
                                <button
                                    onClick={() => this.setState({ showClearAllDialog: false })}
                                    style={{
                                        padding: '8px 16px',
                                        backgroundColor: '#475569',
                                        color: 'white',
                                        border: 'none',
                                        borderRadius: '6px',
                                        cursor: 'pointer',
                                        fontSize: '14px',
                                        fontWeight: '500',
                                        transition: 'background-color 0.2s'
                                    }}
                                    onMouseEnter={(e) => e.currentTarget.style.backgroundColor = '#64748b'}
                                    onMouseLeave={(e) => e.currentTarget.style.backgroundColor = '#475569'}
                                >
                                    {config.clearDialogCancelText || this.t('cancel')}
                                </button>
                                <button
                                    onClick={() => this.confirmClearAll()}
                                    style={{
                                        padding: '8px 16px',
                                        backgroundColor: '#3b82f6',
                                        color: 'white',
                                        border: 'none',
                                        borderRadius: '6px',
                                        cursor: 'pointer',
                                        fontSize: '14px',
                                        fontWeight: '500',
                                        transition: 'background-color 0.2s'
                                    }}
                                    onMouseEnter={(e) => e.currentTarget.style.backgroundColor = '#2563eb'}
                                    onMouseLeave={(e) => e.currentTarget.style.backgroundColor = '#3b82f6'}
                                >
                                    {config.clearDialogConfirmText || 'OK'}
                                </button>
                            </div>
                        </div>
                    </>
                )}

                {this.state.showImportSuccessDialog && (
                    <>
                        <div
                            aria-hidden="true"
                            style={{
                                position: 'fixed',
                                top: 0,
                                left: 0,
                                right: 0,
                                bottom: 0,
                                backgroundColor: 'rgba(0, 0, 0, 0.5)',
                                zIndex: 100000,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center'
                            }}
                            onClick={() => this.setState({ showImportSuccessDialog: false })}
                        />
                        <div
                            role="dialog"
                            aria-modal="true"
                            aria-labelledby="import-dialog-title"
                            tabIndex={-1}
                            ref={(el) => el?.focus()}
                            onKeyDown={(e) => {
                                if (e.key === 'Escape') {
                                    this.setState({ showImportSuccessDialog: false });
                                }
                            }}
                            style={{
                                position: 'fixed',
                                top: '50%',
                                left: '50%',
                                transform: 'translate(-50%, -50%)',
                                backgroundColor: '#1e293b',
                                borderRadius: '8px',
                                padding: '24px',
                                minWidth: '320px',
                                maxWidth: '90%',
                                zIndex: 100001,
                                boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.3), 0 10px 10px -5px rgba(0, 0, 0, 0.2)',
                                color: 'white'
                            }}
                        >
                            <div
                                id="import-dialog-title"
                                style={{
                                    fontSize: '16px',
                                    fontWeight: '600',
                                    marginBottom: '16px',
                                    color: '#f1f5f9'
                                }}
                            >
                                {this.state.importSuccessMessage}
                            </div>
                            <div style={{
                                display: 'flex',
                                gap: '12px',
                                justifyContent: 'flex-end'
                            }}>
                                <button
                                    onClick={() => this.setState({ showImportSuccessDialog: false })}
                                    style={{
                                        padding: '8px 16px',
                                        backgroundColor: '#3b82f6',
                                        color: 'white',
                                        border: 'none',
                                        borderRadius: '6px',
                                        cursor: 'pointer',
                                        fontSize: '14px',
                                        fontWeight: '500',
                                        transition: 'background-color 0.2s'
                                    }}
                                    onMouseEnter={(e) => e.currentTarget.style.backgroundColor = '#2563eb'}
                                    onMouseLeave={(e) => e.currentTarget.style.backgroundColor = '#3b82f6'}
                                >
                                    {this.t('ok')}
                                </button>
                            </div>
                        </div>
                    </>
                )}

                {/* ============== Undo toast (after delete) ============== */}
                {this.state.undoToast && (
                    <div
                        role="status"
                        aria-live="polite"
                        className="undo-toast"
                    >
                        <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                        </svg>
                        <span className="undo-toast-message">{this.state.undoToast.message}</span>
                        <button
                            type="button"
                            className="undo-toast-action"
                            onClick={() => this.undoLastDelete()}
                        >
                            {this.t('undo')}
                        </button>
                        <button
                            type="button"
                            className="undo-toast-close"
                            onClick={() => {
                                if (this.deleteToastTimer) { clearTimeout(this.deleteToastTimer); this.deleteToastTimer = null; }
                                this.setState({ undoToast: null });
                            }}
                            aria-label={this.t('dismissNotification')}
                            title={this.t('firstRunDismiss')}
                        >
                            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                            </svg>
                        </button>
                    </div>
                )}

                {/* ============== Notice toast (plain status message) ============== */}
                {this.state.noticeToast && !this.state.undoToast && (
                    <div role="status" aria-live="polite" className="undo-toast">
                        <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                        <span className="undo-toast-message">{this.state.noticeToast}</span>
                        <button
                            type="button"
                            className="undo-toast-close"
                            onClick={() => {
                                if (this.noticeToastTimer) { clearTimeout(this.noticeToastTimer); this.noticeToastTimer = null; }
                                this.setState({ noticeToast: null });
                            }}
                            aria-label={this.t('dismissNotification')}
                            title={this.t('firstRunDismiss')}
                        >
                            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                            </svg>
                        </button>
                    </div>
                )}

                {/* ============== PDF export progress overlay ============== */}
                {this.state.isExportingPDF && (
                    <div className="pdf-progress-overlay" role="status" aria-live="polite">
                        <div className="pdf-progress-card">
                            <div className="loading-spinner" style={{ width: '24px', height: '24px' }} aria-hidden="true"></div>
                            <div>
                                <div className="pdf-progress-title">{this.t('generatingPdf')}</div>
                                <div className="pdf-progress-hint">{this.t('thisMayTakeAMomentFor')}</div>
                            </div>
                        </div>
                    </div>
                )}

                {/* ============== Import error dialog ============== */}
                {this.state.showImportErrorDialog && (
                    <>
                        <div
                            aria-hidden="true"
                            className="dialog-backdrop"
                            onClick={() => this.setState({ showImportErrorDialog: false })}
                        />
                        <div
                            role="alertdialog"
                            aria-modal="true"
                            aria-labelledby="import-error-title"
                            tabIndex={-1}
                            ref={(el) => el?.focus()}
                            onKeyDown={(e) => {
                                if (e.key === 'Escape') this.setState({ showImportErrorDialog: false });
                            }}
                            className="dialog-card dialog-card-danger"
                        >
                            <div className="dialog-icon dialog-icon-danger" aria-hidden="true">
                                <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" width="22" height="22">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                                </svg>
                            </div>
                            <div id="import-error-title" className="dialog-title">{this.t('importFailed')}</div>
                            <div className="dialog-body">{this.state.importErrorMessage}</div>
                            <div className="dialog-actions">
                                <button
                                    className="action-button"
                                    onClick={() => this.setState({ showImportErrorDialog: false })}
                                >
                                    {this.t('ok')}
                                </button>
                            </div>
                        </div>
                    </>
                )}

                {/* ============== PDF export options dialog ============== */}
                {this.state.showPDFExportDialog && this.state.pendingPDFExport && (
                    <>
                        <div
                            aria-hidden="true"
                            className="dialog-backdrop"
                            onClick={() => this.setState({ showPDFExportDialog: false, pendingPDFExport: null })}
                        />
                        <div
                            role="dialog"
                            aria-modal="true"
                            aria-labelledby="pdf-export-title"
                            tabIndex={-1}
                            ref={(el) => el?.focus()}
                            onKeyDown={(e) => {
                                if (e.key === 'Escape') this.setState({ showPDFExportDialog: false, pendingPDFExport: null });
                            }}
                            className="dialog-card"
                        >
                            <div id="pdf-export-title" className="dialog-title">{this.t('pdfExportOptions')}</div>
                            <div className="dialog-body">
                                <label className="dialog-checkbox-row">
                                    <input
                                        type="checkbox"
                                        checked={this.state.printReadyLabels}
                                        onChange={() => this.togglePrintReadyLabels()}
                                    />
                                    <span>
                                        <span className="dialog-checkbox-title">{this.t('printReadyLabels2')}</span>
                                        <span className="dialog-checkbox-hint">{this.t('addsExtraSpacingBetweenSegmentLabels')}</span>
                                    </span>
                                </label>
                            </div>
                            <div className="dialog-actions">
                                <button
                                    className="action-button"
                                    onClick={() => this.setState({ showPDFExportDialog: false, pendingPDFExport: null })}
                                >
                                    {this.t('cancel')}
                                </button>
                                <button
                                    className="action-button action-button-primary"
                                    onClick={() => {
                                        const pending = this.state.pendingPDFExport;
                                        this.setState({ showPDFExportDialog: false, pendingPDFExport: null });
                                        if (pending) {
                                            if (pending.kind === 'all') this.exportAllToPDF();
                                            else if (pending.measurement) this.exportMeasurementToPDF(pending.measurement);
                                        }
                                    }}
                                >
                                    {this.t('exportPdf')}
                                </button>
                            </div>
                        </div>
                    </>
                )}

                {/* ============== Keyboard shortcuts help popover ============== */}
                {this.state.showShortcutsHelp && (
                    <>
                        <div
                            aria-hidden="true"
                            className="dialog-backdrop"
                            onClick={() => this.setState({ showShortcutsHelp: false })}
                        />
                        <div
                            role="dialog"
                            aria-modal="true"
                            aria-labelledby="shortcuts-help-title"
                            tabIndex={-1}
                            ref={(el) => el?.focus()}
                            onKeyDown={(e) => {
                                if (e.key === 'Escape') this.setState({ showShortcutsHelp: false });
                            }}
                            className="dialog-card"
                        >
                            <div id="shortcuts-help-title" className="dialog-title">{this.t('keyboardShortcuts')}</div>
                            <div className="dialog-body">
                                <table className="shortcuts-table">
                                    <tbody>
                                        <tr><td><kbd>Esc</kbd></td><td>{this.t('cancelActiveDrawingTool')}</td></tr>
                                        <tr><td><kbd>Ctrl</kbd>+<kbd>Z</kbd></td><td>{this.t('undoLastAction')}</td></tr>
                                        <tr><td><kbd>Ctrl</kbd>+<kbd>Y</kbd></td><td>{this.t('redo')}</td></tr>
                                        <tr><td><kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd></td><td>{this.t('redoAlt')}</td></tr>
                                        <tr><td><kbd>Enter</kbd></td><td>{this.t('expandOrCollapseAMeasurementCard')}</td></tr>
                                        <tr><td><kbd>Tab</kbd> / <kbd>Shift</kbd>+<kbd>Tab</kbd></td><td>{this.t('moveBetweenControls')}</td></tr>
                                        <tr><td><kbd>↑</kbd> / <kbd>↓</kbd></td><td>{this.t('navigateWithinDropdownMenus')}</td></tr>
                                    </tbody>
                                </table>
                            </div>
                            <div className="dialog-actions">
                                <button
                                    className="action-button"
                                    onClick={() => this.setState({ showShortcutsHelp: false })}
                                >
                                    {this.t('close')}
                                </button>
                            </div>
                        </div>
                    </>
                )}

                <HelpPopup
                    open={this.state.helpOpen}
                    onClose={this.closeHelp}
                    sections={buildHelpSections(this.t, this.helpFeatures())}
                    title={this.t('helpTitle')}
                    intro={this.t('helpIntro')}
                    searchPlaceholder={this.t('helpSearchPlaceholder')}
                    noMatches={this.t('helpNoMatches')}
                    closeLabel={this.t('close')}
                />
            </div>
        );
    }
}