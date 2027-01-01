package io.mateu.core.domain.out.fragmentmapper.mappers;

import io.mateu.dtos.ClientSideComponentDto;
import io.mateu.dtos.PlanningBlockDto;
import io.mateu.dtos.PlanningBoardDto;
import io.mateu.dtos.PlanningResourceDto;
import io.mateu.uidl.data.PlanningBoard;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.temporal.ChronoUnit;
import java.util.List;

public class PlanningBoardMapper {

  public static ClientSideComponentDto mapPlanningBoardToDto(PlanningBoard planningBoard) {
    return new ClientSideComponentDto(
        PlanningBoardDto.builder()
            .resources(
                planningBoard.resources() != null
                    ? planningBoard.resources().stream()
                        .map(
                            resource ->
                                PlanningResourceDto.builder()
                                    .id(resource.id())
                                    .label(resource.label())
                                    .group(resource.group())
                                    .attributes(
                                        resource.attributes() != null
                                            ? resource.attributes()
                                            : List.of())
                                    .icon(resource.icon())
                                    .build())
                        .toList()
                    : List.of())
            .blocks(
                planningBoard.blocks() != null
                    ? planningBoard.blocks().stream()
                        .map(
                            block ->
                                PlanningBlockDto.builder()
                                    .id(block.id())
                                    .resourceId(block.resourceId())
                                    .start(moment(block.start(), block.startTime()))
                                    .end(
                                        moment(
                                            block.end() == null && block.endTime() != null
                                                ? block.start()
                                                : block.end(),
                                            block.endTime()))
                                    .label(block.label())
                                    .color(block.color())
                                    .status(block.status())
                                    .icon(block.icon())
                                    .summary(block.summary())
                                    .build())
                        .toList()
                    : List.of())
            .from(planningBoard.from() != null ? planningBoard.from().toString() : null)
            .to(planningBoard.to() != null ? planningBoard.to().toString() : null)
            .moveActionId(planningBoard.moveActionId())
            .selectActionId(planningBoard.selectActionId())
            .attributeColumns(
                planningBoard.attributeColumns() != null
                    ? planningBoard.attributeColumns()
                    : List.of())
            .resizeActionId(planningBoard.resizeActionId())
            .openActionId(planningBoard.openActionId())
            .rangeSelectActionId(planningBoard.rangeSelectActionId())
            .slotMinutes(planningBoard.slotMinutes())
            .dayStart(time(planningBoard.dayStart()))
            .dayEnd(time(planningBoard.dayEnd()))
            .build(),
        planningBoard.id(),
        List.of(),
        planningBoard.style(),
        planningBoard.cssClasses(),
        null);
  }

  /** {@code 2027-01-04}, or {@code 2027-01-04T08:10} when the block says its time. */
  private static String moment(LocalDate date, LocalTime time) {
    return date == null ? null : time == null ? date.toString() : date + "T" + time(time);
  }

  private static String time(LocalTime time) {
    return time == null ? null : time.truncatedTo(ChronoUnit.MINUTES).toString();
  }
}
