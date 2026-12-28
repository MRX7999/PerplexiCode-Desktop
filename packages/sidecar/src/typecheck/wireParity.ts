/**
 * Compile-time proof that the vendored core types still fit their wire twins in @pcd/protocol.
 * `npm run typecheck --workspace=@pcd/sidecar` fails as soon as a core type changes shape (after a
 * core sync) in a way the UI would not understand. Nothing here runs; it is never imported.
 *
 * Direction core -> wire is what matters: the sidecar sends core values to the UI as-is.
 * Where the sidecar also hands UI values back to the core, the reverse direction is checked too.
 */
import type * as Wire from '@pcd/protocol';
import type * as CoreAgent from '@core/agent/types';
import type * as CoreTypes from '@core/core/types';
import type * as CoreApi from '@core/api/types';
import type { ComputeModeOption as CoreComputeModeOption, ModelInfo as CoreModelInfo } from '@core/api/modelCatalog';
import type { ModelActionRoleMeta, ModelRoutingConfig as CoreRouting, ModelRoutingPreset } from '@core/core/modelRouting';
import type { TodoItem as CoreTodo } from '@core/agent/toolParser';
import type { ModeConfig } from '@core/agent/modes';

/** Compiles only when A is assignable to B. */
type Assert<A extends B, B> = A extends B ? true : never;
/** true only when A and B are mutually assignable. */
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
/** Compiles only when every entry is true; tsc names the index of the pair that drifted. */
type AllTrue<T extends true[]> = T;

export type WireParity = AllTrue<
  [
    // Conversation
    Same<CoreAgent.DiffLine, Wire.DiffLine>,
    Same<CoreAgent.AskKind, Wire.AskKind>,
    Same<CoreAgent.ToolInfo, Wire.ToolInfo>,
    Assert<CoreAgent.UiMessage, Wire.UiMessage>,
    Same<CoreAgent.UiMessage['type'], Wire.UiMessageType>,
    Same<CoreTodo, Wire.TodoItem>,
    Same<CoreAgent.TodoItem, Wire.TodoItem>,
    Same<CoreAgent.TaskStatus['state'], Wire.TaskState>,
    Assert<CoreAgent.TaskStatus, Wire.TaskStatus>,
    Assert<CoreAgent.TaskStateBanner, Wire.TaskStateBanner>,
    Same<CoreAgent.TaskBannerPhase, Wire.TaskBannerPhase>,
    Same<CoreAgent.WorktreeResultCard, Wire.WorktreeResultCard>,
    Same<CoreAgent.WorktreeChangedFile, Wire.WorktreeChangedFile>,
    // Events
    Same<CoreTypes.CoreEvent, Wire.CoreEvent>,
    Same<CoreTypes.TimedCoreEvent, Wire.TimedCoreEvent>,
    Same<CoreTypes.VerificationStatus, Wire.VerificationStatus>,
    Same<CoreTypes.PermissionMode, Wire.PermissionMode>,
    // Settings and models
    Same<CoreAgent.AutoApproveSettings, Wire.AutoApproveSettings>,
    Same<CoreAgent.AgentSettings, Wire.AgentSettings>,
    Same<CoreApi.ComputeMode, Wire.ComputeMode>,
    Assert<CoreAgent.ModelSelection, Wire.ModelSelection>,
    Same<CoreRouting, Wire.ModelRoutingConfig>,
    Same<ModelActionRoleMeta['id'], Wire.ModelActionRole>,
    Same<ModelRoutingPreset['id'], Wire.RoutingPreset['id']>,
    Same<ModelRoutingPreset['requiredPlan'], Wire.RoutingPreset['requiredPlan']>,
    Same<ModelActionRoleMeta['category'], Wire.RoutingRoleInfo['category']>,
    Same<CoreApi.AccountStatus, Wire.AccountStatus>,
    Same<CoreApi.AccountPlan, Wire.AccountPlan>,
    Assert<
      Pick<CoreModelInfo, 'id' | 'label' | 'category' | 'description' | 'requiredPlan' | 'supportsThinking' | 'provider' | 'isNew'>,
      Omit<Wire.ModelInfo, 'available'>
    >,
    Assert<Pick<CoreComputeModeOption, 'id' | 'label' | 'shortLabel' | 'description' | 'requiredPlan'>, Omit<Wire.ComputeModeOption, 'available'>>,
    Assert<Pick<ModeConfig, 'slug' | 'name' | 'icon' | 'description' | 'whenToUse'>, Omit<Wire.ModeInfo, 'kinds'>>,
  ]
>;
