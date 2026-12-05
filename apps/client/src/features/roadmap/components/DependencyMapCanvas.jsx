import { useCallback, useEffect, useMemo } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useTheme } from '../../../context/ThemeContext.jsx';
import { STATE_LABELS, TYPE_LABELS } from './roadmap-constants.js';
import { buildVerticalDagLayout } from './roadmap-tree-helpers.js';

const STATE_ICONS = {
  verified: '★',
  completed: '✓',
  in_progress: '●',
  unlocked: '○',
  locked: '🔒',
};

const CANVAS_THEME_PALETTE = {
  light: {
    requiredEdge: '#756F67',
    recommendedEdge: '#938C83',
    upstreamEdge: '#D99A16',
    connectedEdge: '#547C35',
    dimEdge: '#E8E3DA',
    labelBg: '#FFFFFF',
    minimapBg: '#FFFFFF',
    minimapMask: 'rgba(250, 249, 245, 0.72)',
    minimapNode: '#E8E3DA',
    minimapActiveNode: '#547C35',
  },
  dark: {
    requiredEdge: '#B5BDB3',
    recommendedEdge: '#929D90',
    upstreamEdge: '#E6B65B',
    connectedEdge: '#729B43',
    dimEdge: '#364438',
    labelBg: '#222D24',
    minimapBg: '#222D24',
    minimapMask: 'rgba(21, 28, 23, 0.74)',
    minimapNode: '#364438',
    minimapActiveNode: '#729B43',
  },
};

function StageBandNode({ data }) {
  const bandStyle =
    data.stageStatus === 'completed'
      ? 'border-[var(--success)]/35 bg-[var(--success)]/10'
      : data.stageStatus === 'active'
        ? 'border-[var(--color-soft-green)] bg-[var(--bg-active-nav)]'
        : 'border-[var(--border-color)] bg-[var(--bg-elevated)]/70';

  const statusTextClass =
    data.stageStatus === 'completed'
      ? 'text-[var(--success)]'
      : data.stageStatus === 'active'
        ? 'text-[var(--color-primary)]'
        : 'text-[var(--text-secondary)]';

  return (
    <div
      className={`h-full w-full rounded-xl border px-4 py-3 ${bandStyle}`}
      style={{ pointerEvents: 'none' }}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs">
          <span className="font-mono font-semibold tabular-nums text-[var(--text-secondary)]">
            STAGE {String(data.stageNumber).padStart(2, '0')}
          </span>
          <span className="text-[var(--border-color)]" aria-hidden="true">
            ·
          </span>
          <span className="font-bold text-[var(--text-primary)]">{data.title}</span>
        </div>
        <span className={`font-mono text-xs font-semibold tabular-nums ${statusTextClass}`}>
          {data.doneCount}/{data.totalCount} completed
        </span>
      </div>
    </div>
  );
}

function VerticalActivityNode({ data, selected }) {
  const icon = STATE_ICONS[data.state] || '○';

  let cardStyle = 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)]';
  if (selected) {
    cardStyle = 'border-[var(--color-primary)] bg-[var(--bg-active-nav)] ring-2 ring-[var(--focus-ring)]/50 text-[var(--text-primary)]';
  } else if (data.isNextBestAction) {
    cardStyle = 'border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] text-[var(--text-primary)]';
  } else if (data.isUpstream) {
    cardStyle = 'border-[var(--warning)]/60 bg-[var(--warning)]/12 text-[var(--text-primary)]';
  } else if (data.isDownstream) {
    cardStyle = 'border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] text-[var(--text-primary)]';
  } else if (data.state === 'completed' || data.state === 'verified') {
    cardStyle = 'border-[var(--success)]/40 bg-[var(--success)]/10 text-[var(--text-primary)]';
  } else if (data.state === 'locked') {
    cardStyle = 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]';
  }

  return (
    <div
      className={`w-[256px] rounded-xl border px-3.5 py-2.5 shadow-xs transition-opacity ${cardStyle} ${
        data.isDimmed ? 'opacity-45' : 'opacity-100'
      }`}
    >
      <Handle
        type="target"
        position={Position.Top}
        className="!h-2 !w-2 !border-[var(--bg-surface)] !bg-[var(--text-muted)]"
      />

      {data.isNextBestAction ? (
        <div className="mb-1 text-[10px] font-bold text-[var(--color-primary)]">
          Next Best Action
        </div>
      ) : data.isUpstream ? (
        <div className="mb-1 text-[10px] font-bold text-[var(--warning)]">
          Prerequisite
        </div>
      ) : data.isDownstream ? (
        <div className="mb-1 text-[10px] font-bold text-[var(--color-primary)]">
          Unlocks next
        </div>
      ) : null}

      <div className="flex items-start gap-2">
        <span className="mt-0.5 text-xs leading-none" aria-hidden="true">
          {icon}
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-xs font-bold leading-snug text-[var(--text-primary)]">
            {data.title}
          </div>
          <div className="mt-1 flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
            <span>{STATE_LABELS[data.state] || data.state}</span>
            <span aria-hidden="true">·</span>
            <span>{TYPE_LABELS[data.nodeType] || 'Activity'}</span>
          </div>
        </div>
      </div>

      <Handle
        type="source"
        position={Position.Bottom}
        className="!h-2 !w-2 !border-[var(--bg-surface)] !bg-[var(--text-muted)]"
      />
    </div>
  );
}

const NODE_TYPES = {
  stageBandNode: StageBandNode,
  verticalActivityNode: VerticalActivityNode,
};

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  );
}

function DependencyMapInner({
  stages = [],
  nodes = [],
  edges = [],
  selectedNodeId = '',
  nextBestActionNodeId = '',
  relatedHighlight = null,
  onSelectNode,
  onFocusNextBestAction,
}) {
  const { setCenter, fitView } = useReactFlow();
  const { resolvedTheme } = useTheme();
  const mapPalette = CANVAS_THEME_PALETTE[resolvedTheme === 'dark' ? 'dark' : 'light'];

  const layout = useMemo(
    () => buildVerticalDagLayout(stages, nodes, edges),
    [stages, nodes, edges],
  );

  const upstreamSet = relatedHighlight?.upstreamNodeIds || new Set();
  const downstreamSet = relatedHighlight?.downstreamNodeIds || new Set();
  const connectedEdgeSet = relatedHighlight?.connectedEdgeIds || new Set();
  const hasActiveHighlight = Boolean(selectedNodeId && connectedEdgeSet.size > 0);

  const flowNodes = useMemo(() => {
    const bandNodes = layout.stageBands.map((band) => ({
      id: band.id,
      type: 'stageBandNode',
      position: { x: band.x, y: band.y },
      style: { width: band.width, height: band.height, zIndex: -1 },
      selectable: false,
      draggable: false,
      focusable: false,
      data: band,
    }));

    const activityNodes = nodes.map((node) => {
      const pos = layout.nodePositions.get(node.nodeId) || { x: 0, y: 0 };
      const isSelected = node.nodeId === selectedNodeId;
      const isNextBestAction = Boolean(
        nextBestActionNodeId && node.nodeId === nextBestActionNodeId,
      );
      const isUpstream = upstreamSet.has(node.nodeId);
      const isDownstream = downstreamSet.has(node.nodeId);
      const isDimmed =
        hasActiveHighlight && !isSelected && !isUpstream && !isDownstream && !isNextBestAction;

      return {
        id: node.nodeId,
        type: 'verticalActivityNode',
        position: pos,
        selected: isSelected,
        style: { zIndex: 2 },
        data: {
          title: node.title,
          nodeType: node.nodeType,
          state: node.state,
          availability: node.availability,
          isNextBestAction,
          isUpstream,
          isDownstream,
          isDimmed,
        },
      };
    });

    return [...bandNodes, ...activityNodes];
  }, [
    layout,
    nodes,
    selectedNodeId,
    nextBestActionNodeId,
    upstreamSet,
    downstreamSet,
    hasActiveHighlight,
  ]);

  const flowEdges = useMemo(() => {
    return edges
      .filter((edge) => edge.edgeType !== 'produces_evidence')
      .map((edge) => {
        const isConnected = connectedEdgeSet.has(edge.edgeId);
        const isUpstreamEdge =
          isConnected && (edge.target === selectedNodeId || upstreamSet.has(edge.target));
        const isRequired = edge.edgeType === 'required_prerequisite';

        const strokeColor = !hasActiveHighlight
          ? isRequired
            ? mapPalette.requiredEdge
            : mapPalette.recommendedEdge
          : isConnected
            ? isUpstreamEdge
              ? mapPalette.upstreamEdge
              : mapPalette.connectedEdge
            : mapPalette.dimEdge;

        const labelText =
          edge.edgeType === 'required_prerequisite'
            ? 'Required'
            : edge.edgeType === 'recommended_dependency'
              ? 'Recommended'
              : 'Sequence';

        return {
          id: edge.edgeId,
          source: edge.source,
          target: edge.target,
          type: 'smoothstep',
          // Show labels ONLY on focused dependency chains so the canvas never turns into spaghetti
          label: isConnected ? labelText : undefined,
          labelStyle: isConnected
            ? { fontSize: 10, fontWeight: 700, fill: strokeColor }
            : undefined,
          labelBgStyle: isConnected
            ? { fill: mapPalette.labelBg, fillOpacity: 0.94 }
            : undefined,
          labelBgPadding: [4, 2],
          labelBgBorderRadius: 4,
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color: strokeColor,
            width: isConnected ? 16 : 12,
            height: isConnected ? 16 : 12,
          },
          animated: false,
          selectable: false,
          style: {
            stroke: strokeColor,
            strokeWidth: isConnected ? 2.2 : 1.25,
            strokeDasharray: isRequired ? undefined : '5 4',
            opacity: hasActiveHighlight ? (isConnected ? 1 : 0.25) : 0.7,
          },
        };
      });
  }, [edges, connectedEdgeSet, selectedNodeId, upstreamSet, hasActiveHighlight, mapPalette]);

  const centerOnNode = useCallback(
    (targetId) => {
      if (!targetId) return;
      const pos = layout.nodePositions.get(targetId);
      if (!pos) return;
      const duration = prefersReducedMotion() ? 0 : 280;
      setCenter(pos.x + layout.nodeWidth / 2, pos.y + layout.nodeHeight / 2, {
        zoom: 0.82,
        duration,
      });
    },
    [layout, setCenter],
  );

  useEffect(() => {
    const focusId = selectedNodeId || nextBestActionNodeId || nodes[0]?.nodeId;
    if (!focusId) return;
    const timer = window.setTimeout(() => centerOnNode(focusId), 60);
    return () => window.clearTimeout(timer);
  }, [selectedNodeId, nextBestActionNodeId, nodes, centerOnNode]);

  return (
    <section
      className="overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)]"
      aria-label="Vertical career dependency map"
    >
      {/* Clean Map Header & Legend Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-color)] px-4 py-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--text-secondary)]">
          <span className="font-semibold text-[var(--text-primary)]">Vertical Dependency Map</span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[var(--warning)]" aria-hidden="true" />
            Upstream prerequisite
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[var(--color-primary)]" aria-hidden="true" />
            Selected / Unlocks next
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedNodeId ? (
            <button
              type="button"
              onClick={() => centerOnNode(selectedNodeId)}
              className="inline-flex min-h-[34px] items-center rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
            >
              Center selected
            </button>
          ) : null}

          {nextBestActionNodeId ? (
            <button
              type="button"
              onClick={() => {
                onFocusNextBestAction?.();
                centerOnNode(nextBestActionNodeId);
              }}
              className="inline-flex min-h-[34px] items-center rounded-md border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] px-2.5 text-xs font-semibold text-[var(--color-primary)] hover:border-[var(--color-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
            >
              Focus next action
            </button>
          ) : null}

          <button
            type="button"
            onClick={() =>
              fitView({
                padding: 0.14,
                minZoom: 0.35,
                maxZoom: 0.95,
                duration: prefersReducedMotion() ? 0 : 260,
              })
            }
            className="inline-flex min-h-[34px] items-center rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
          >
            Fit all
          </button>
        </div>
      </div>

      {/* Top-to-Bottom Canvas */}
      <div className="h-[640px] w-full bg-[var(--bg-main)]">
        <ReactFlow
          nodes={flowNodes}
          edges={flowEdges}
          nodeTypes={NODE_TYPES}
          colorMode={resolvedTheme === 'dark' ? 'dark' : 'light'}
          minZoom={0.35}
          maxZoom={1.25}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable
          edgesReconnectable={false}
          onNodeClick={(_event, node) => {
            if (node.type === 'verticalActivityNode') {
              onSelectNode(node.id);
            }
          }}
          proOptions={{ hideAttribution: false }}
        >
          <Background
            variant={BackgroundVariant.Dots}
            gap={24}
            size={1}
            color={resolvedTheme === 'dark' ? '#364438' : '#E8E3DA'}
          />
          <Controls
            showInteractive={false}
            className="!border-[var(--border-color)] !bg-[var(--bg-surface)] !shadow-sm [&>button]:!border-[var(--border-color)] [&>button]:!bg-[var(--bg-surface)] [&>button]:!text-[var(--text-primary)] [&>button:hover]:!bg-[var(--bg-elevated)] [&_svg]:!fill-current"
          />
          <MiniMap
            pannable
            zoomable
            nodeStrokeWidth={2}
            maskColor={mapPalette.minimapMask}
            nodeColor={(node) =>
              node.type === 'stageBandNode'
                ? 'transparent'
                : node.selected
                  ? mapPalette.minimapActiveNode
                  : mapPalette.minimapNode
            }
            style={{
              backgroundColor: mapPalette.minimapBg,
              border: '1px solid var(--border-color)',
            }}
          />
        </ReactFlow>
      </div>
    </section>
  );
}

export default function DependencyMapCanvas(props) {
  return (
    <ReactFlowProvider>
      <DependencyMapInner {...props} />
    </ReactFlowProvider>
  );
}
