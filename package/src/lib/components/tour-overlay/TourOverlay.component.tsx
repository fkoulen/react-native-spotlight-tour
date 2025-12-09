import {
  arrow,
  flip,
  type FlipOptions,
  type Middleware,
  offset,
  shift,
  type ShiftOptions,
  useFloating,
  type UseFloatingOptions,
} from '@floating-ui/react-native';
import {
  type ComponentType,
  forwardRef,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
} from 'react';
import { Animated, type ColorValue, type LayoutRectangle, Platform, Pressable, View } from 'react-native';
import { Defs, Mask, Rect, Svg } from 'react-native-svg';

import { vh, vw } from '../../../helpers/responsive';
import {
  type BackdropPressBehavior,
  type Motion,
  type OSConfig,
  type Shape,
  type ShapeOptions,
  SpotlightTourContext,
  type TooltipProps,
  type TourStep,
} from '../../SpotlightTour.context';

import { arrowCss, Css, DEFAULT_ARROW } from './TourOverlay.styles';
import { CircleShape } from './shapes/CircleShape.component';
import { RectShape } from './shapes/RectShape.component';

import type { Optional, ToOptional } from '../../../helpers/common';
import type { ShapeProps } from '../../../helpers/shape';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

export interface TourOverlayRef {
  hideTooltip: () => Promise<Animated.EndResult>;
}

interface TourOverlayProps extends ToOptional<TooltipProps> {
  backdropOpacity: number;
  color: ColorValue;
  current: Optional<number>;
  motion: Motion;
  nativeDriver: boolean | OSConfig<boolean>;
  onBackdropPress: Optional<BackdropPressBehavior>;
  shape: Shape | ShapeOptions;
  spot: LayoutRectangle;
  tourStep: TourStep;
}

export const TourOverlay = forwardRef<TourOverlayRef, TourOverlayProps>((props, ref) => {
  const {
    backdropOpacity,
    color,
    current,
    motion,
    nativeDriver,
    onBackdropPress,
    shape,
    spot,
    tourStep,
    ...tooltipProps
  } = props;

  const { goTo, next, pause, previous, resume, start, steps, stop } = useContext(SpotlightTourContext);

  const arrowRef = useRef<View>(null);

  const floating = useMemo((): TooltipProps => ({
    arrow: tourStep.arrow ?? tooltipProps.arrow,
    flip: tourStep.flip ?? tooltipProps.flip,
    offset: tourStep.offset ?? tooltipProps.offset,
    placement: tourStep.placement ?? tooltipProps.placement,
    shift: tourStep.shift ?? tooltipProps.shift,
  }), [tooltipProps, tourStep.arrow, tourStep.flip, tourStep.offset, tourStep.placement, tourStep.shift]);

  const floatingOptions = useMemo(() => {
    return makeFloatingOptions(arrowRef, floating);
  }, [floating]);

  const { floatingStyles, middlewareData, placement, refs } = useFloating(floatingOptions);

  const tooltipOpacity = useRef(new Animated.Value(0));

  const stepMotion = useMemo((): Motion => {
    return tourStep.motion ?? motion;
  }, [tourStep, motion]);

  const shapeOptions = useMemo((): Required<ShapeOptions> => {
    const options = tourStep.shape ?? shape;
    const padding = 16;

    return typeof options !== 'string'
      ? { padding, type: 'circle', ...options }
      : { padding, type: options };
  }, [tourStep, shape]);

  const useNativeDriver = useMemo(() => {
    const driverConfig: OSConfig<boolean> = typeof nativeDriver === 'boolean'
      ? { android: nativeDriver, ios: nativeDriver, web: nativeDriver }
      : nativeDriver;

    return Platform.select({
      android: driverConfig.android,
      default: false,
      ios: driverConfig.ios,
      web: false,
    });
  }, [nativeDriver]);

  const ShapeMask = useMemo(<P extends ShapeProps>(): ComponentType<P> => {
    switch (shapeOptions.type) {
      case 'circle':
        return CircleShape;
      case 'rectangle':
        return RectShape;
    }
  }, [shapeOptions]);

  const handleBackdropPress = useCallback((): void => {
    const handler = tourStep.onBackdropPress ?? onBackdropPress;

    if (handler !== undefined && current !== undefined) {
      switch (handler) {
        case 'continue':
          return next();

        case 'stop':
          return stop();

        default:
          return handler({ current, goTo, next, pause, previous, resume, start, status: 'running', stop });
      }
    }
  }, [tourStep, onBackdropPress, current, goTo, next, previous, start, stop, pause, resume]);

  const handleSpotPress = useCallback((): void => {
    const handler = tourStep.onSpotPress;

    if (handler !== undefined && current !== undefined) {
      return handler({ current, goTo, next, pause, previous, resume, start, status: 'running', stop });
    }
  }, [tourStep, current, goTo, next, previous, start, stop, pause, resume]);

  useEffect(() => {
    const { height, width } = spot;

    if ([height, width].every(value => value > 0)) {
      Animated.timing(tooltipOpacity.current, {
        delay: 400,
        duration: 400,
        toValue: 1,
        useNativeDriver,
      })
        .start();
    }
  }, [spot, useNativeDriver]);

  useImperativeHandle<TourOverlayRef, TourOverlayRef>(ref, () => ({
    hideTooltip: () => {
      return new Promise(resolve => {
        if (current !== undefined) {
          Animated.timing(tooltipOpacity.current, {
            duration: 400,
            toValue: 0,
            useNativeDriver,
          })
            .start(resolve);
        } else {
          resolve({ finished: true });
        }
      });
    },
  }), [current, useNativeDriver]);

  if (current == undefined) {
    return null;
  }

  const paddedTop = spot.y - shapeOptions.padding;
  const paddedBottom = spot.y + spot.height + shapeOptions.padding;
  const paddedLeft = spot.x - shapeOptions.padding;
  const paddedRight = spot.x + spot.width + shapeOptions.padding;

  const isInsideHole = (x: number, y: number) =>
    x >= paddedLeft &&
    x <= paddedRight &&
    y >= paddedTop &&
    y <= paddedBottom;

  const gesture = Gesture.Tap().runOnJS(true).onEnd((event) => {
    if (isInsideHole(event.x, event.y)) {
      handleSpotPress();
    } else {
      handleBackdropPress();
    }
  });

  return (
    <View
      style={Css.absoluteFill}
      pointerEvents={'box-none'}
    >
      <View testID="Overlay View" style={Css.absoluteFill} pointerEvents={tourStep.interactiveSpot ? 'none' : 'auto'}>
        <GestureDetector gesture={gesture}>
          <Svg
            testID="Spot Svg"
            height={vh(100)}
            width={vw(100)}
            viewBox={`0 0 ${vw(100)} ${vh(100)}`}
            shouldRasterizeIOS={true}
            renderToHardwareTextureAndroid={true}
          >
            <Defs>
              <Mask id="mask" x={0} y={0} height="100%" width="100%">
                <Rect height={vh(100)} width={vw(100)} fill="#fff" />
                <ShapeMask
                  spot={spot}
                  setReference={refs.setReference}
                  motion={stepMotion}
                  padding={shapeOptions.padding}
                  useNativeDriver={useNativeDriver}
                />
              </Mask>
            </Defs>
            <Rect
              height={vh(100)}
              width={vw(100)}
              fill={color}
              mask="url(#mask)"
              opacity={backdropOpacity}
            />
          </Svg>
        </GestureDetector>
      </View>

      <View style={Css.absoluteFill} pointerEvents={'box-none'}>
        {tourStep.interactiveSpot && (
          // Add buttons that cover the area of a backdrop and handle the backdrop press
          <>
            <Pressable
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                right: 0,
                height: Math.max(paddedTop, 0),
              }}
              pointerEvents={'box-only'}
              onPress={handleBackdropPress}
            />

            <Pressable
              style={{
                position: 'absolute',
                left: 0,
                top: paddedBottom,
                right: 0,
                bottom: 0,
              }}
              pointerEvents={'box-only'}
              onPress={handleBackdropPress}
            />

            <Pressable
              style={{
                position: 'absolute',
                left: 0,
                top: paddedTop,
                width: Math.max(paddedLeft, 0),
                height: paddedBottom - paddedTop,
              }}
              pointerEvents={'box-only'}
              onPress={handleBackdropPress}
            />

            <Pressable
              style={{
                position: 'absolute',
                left: paddedRight,
                top: paddedTop,
                right: 0,
                height: paddedBottom - paddedTop,
              }}
              pointerEvents={'box-only'}
              onPress={handleBackdropPress}
            />
          </>
        )}

        <Animated.View
          ref={refs.setFloating}
          testID="Tooltip View"
          style={{ ...floatingStyles, opacity: tooltipOpacity.current }}
          pointerEvents={'box-none'}
        >
          <tourStep.render
            current={current}
            isFirst={current === 0}
            isLast={current === steps.length - 1}
            next={next}
            previous={previous}
            stop={stop}
            pause={pause}
            resume={resume}
            goTo={goTo}
          />
          {floating.arrow !== false && (
            <View
              style={[
                Css.tooltipArrow,
                arrowCss({
                  arrow: typeof floating.arrow !== 'boolean'
                    ? floating.arrow
                    : undefined,
                  data: middlewareData.arrow,
                  placement,
                }),
              ]}
              ref={arrowRef}
            />
          )}
        </Animated.View>
      </View>
    </View>
  );
});

function makeFloatingOptions(arrowRef: RefObject<null | View>, props: Optional<TooltipProps>): UseFloatingOptions {
  const arrowOption = typeof props?.arrow === 'boolean'
    ? DEFAULT_ARROW
    : props?.arrow;
  const { size } = typeof arrowOption === 'number'
    ? { ...DEFAULT_ARROW, size: arrowOption }
    : { ...DEFAULT_ARROW, ...arrowOption };
  const baseOffset = props?.offset || 4;
  const offsetValue = props?.arrow !== false
    ? (Math.sqrt(2 * size ** 2) / 2) + baseOffset
    : baseOffset;
  const arrowMw = props?.arrow !== false
    ? arrow({ element: arrowRef })
    : undefined;
  const flipMw = flipMiddleware(props?.flip);
  const offsetMw = props?.offset !== 0
    ? offset(offsetValue)
    : undefined;
  const shiftMw = shiftMiddleware(props?.shift);

  return {
    middleware: [flipMw, offsetMw, shiftMw, arrowMw].filter(Boolean),
    placement: props?.placement,
  };
}

function flipMiddleware(flipProps: Optional<boolean | FlipOptions>): Optional<Middleware> {
  if (flipProps !== false) {
    return flip(flipProps === true ? undefined : flipProps);
  }

  return undefined;
}

function shiftMiddleware(shiftProps: Optional<boolean | ShiftOptions>): Optional<Middleware> {
  if (shiftProps !== false) {
    return shift(shiftProps === true ? undefined : shiftProps);
  }

  return undefined;
}
