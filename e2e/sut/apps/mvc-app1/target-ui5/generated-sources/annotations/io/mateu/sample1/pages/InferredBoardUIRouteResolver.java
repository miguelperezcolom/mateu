package io.mateu.sample1.pages;

import io.mateu.uidl.interfaces.RoutedClassProvider;
import jakarta.inject.Named;

@Named
public class InferredBoardUIRouteResolver implements RoutedClassProvider {

    @Override
    public Class<?> routedClass() {
        return InferredBoard.class;
    }

}

