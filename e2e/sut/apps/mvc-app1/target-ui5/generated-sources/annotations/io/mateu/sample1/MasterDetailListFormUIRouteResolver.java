package io.mateu.sample1;

import io.mateu.uidl.interfaces.RoutedClassProvider;
import jakarta.inject.Named;

@Named
public class MasterDetailListFormUIRouteResolver implements RoutedClassProvider {

    @Override
    public Class<?> routedClass() {
        return MasterDetailListForm.class;
    }

}

