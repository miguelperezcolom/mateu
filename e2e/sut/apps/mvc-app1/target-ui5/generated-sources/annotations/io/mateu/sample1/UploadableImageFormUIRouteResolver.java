package io.mateu.sample1;

import io.mateu.uidl.interfaces.RoutedClassProvider;
import jakarta.inject.Named;

@Named
public class UploadableImageFormUIRouteResolver implements RoutedClassProvider {

    @Override
    public Class<?> routedClass() {
        return UploadableImageForm.class;
    }

}

