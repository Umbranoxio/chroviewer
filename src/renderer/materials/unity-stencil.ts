import {
  AlwaysStencilFunc,
  DecrementStencilOp,
  DecrementWrapStencilOp,
  EqualStencilFunc,
  GreaterEqualStencilFunc,
  GreaterStencilFunc,
  IncrementStencilOp,
  IncrementWrapStencilOp,
  InvertStencilOp,
  KeepStencilOp,
  LessEqualStencilFunc,
  LessStencilFunc,
  NeverStencilFunc,
  NotEqualStencilFunc,
  ReplaceStencilOp,
  ZeroStencilOp,
} from 'three';

export function unityStencilFunc(value: number) {
  switch (value) {
    case 1:
      return NeverStencilFunc;
    case 2:
      return LessStencilFunc;
    case 3:
      return EqualStencilFunc;
    case 4:
      return LessEqualStencilFunc;
    case 5:
      return GreaterStencilFunc;
    case 6:
      return NotEqualStencilFunc;
    case 7:
      return GreaterEqualStencilFunc;
    default:
      return AlwaysStencilFunc;
  }
}

export function unityStencilOp(value: number) {
  switch (value) {
    case 1:
      return ZeroStencilOp;
    case 2:
      return ReplaceStencilOp;
    case 3:
      return IncrementStencilOp;
    case 4:
      return DecrementStencilOp;
    case 5:
      return InvertStencilOp;
    case 6:
      return IncrementWrapStencilOp;
    case 7:
      return DecrementWrapStencilOp;
    default:
      return KeepStencilOp;
  }
}
